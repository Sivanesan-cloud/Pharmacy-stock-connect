import mongoose from 'mongoose';
import Shop from '../models/Shop.js';
import Sale from '../models/Sale.js';
import Inventory from '../models/Inventory.js';
import StockTransaction from '../models/StockTransaction.js';
import StockVerification from '../models/StockVerification.js';
import PurchaseOrder from '../models/PurchaseOrder.js';
import GoodsReceipt from '../models/GoodsReceipt.js';
import ApiError from '../utils/ApiError.js';
import { ROLES } from '../utils/constants.js';
import { parseKolkataDateRange, startOfTodayKolkata } from '../utils/dates.js';

const resolveShopIds = async (user, shopId) => {
  if (![ROLES.SUPER_ADMIN, ROLES.OWNER].includes(user.role)) {
    throw new ApiError(403, 'You are not authorized to view reports');
  }
  if (shopId) {
    const shop = await Shop.findById(shopId).select('_id ownerId');
    if (!shop) throw new ApiError(404, 'Shop not found');
    if (user.role === ROLES.OWNER && String(shop.ownerId) !== String(user._id)) {
      throw new ApiError(403, 'You are not authorized to view reports for this shop');
    }
    return [shop._id];
  }
  const q = user.role === ROLES.OWNER ? { ownerId: user._id } : {};
  const shops = await Shop.find(q).select('_id');
  return shops.map((s) => s._id);
};

const getRange = (from, to) => {
  const parsed = parseKolkataDateRange(from, to, 366);
  if (parsed.error) throw new ApiError(400, parsed.error);
  return parsed;
};

export const salesReport = async (user, { shopId, from, to, groupBy = 'day' } = {}) => {
  const shopIds = await resolveShopIds(user, shopId);
  const { start, end, fromDay, toDay } = getRange(from, to);
  const match = { shopId: { $in: shopIds }, createdAt: { $gte: start, $lte: end } };

  const formatMap = { day: '%Y-%m-%d', week: '%G-W%V', month: '%Y-%m' };
  const dateFormat = formatMap[groupBy] || '%Y-%m-%d';

  const [byPeriod, byEmployee, byPaymentMethod] = await Promise.all([
    Sale.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$createdAt', timezone: 'Asia/Kolkata' } },
          invoiceCount: { $sum: 1 },
          taxablePaise: { $sum: '$subtotalTaxablePaise' },
          gstPaise: { $sum: '$totalGstPaise' },
          grandTotalPaise: { $sum: '$grandTotalPaise' },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, period: '$_id', invoiceCount: 1, taxablePaise: 1, gstPaise: 1, grandTotalPaise: 1 } },
    ]),
    Sale.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$employeeId',
          invoiceCount: { $sum: 1 },
          grandTotalPaise: { $sum: '$grandTotalPaise' },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $project: { _id: 0, employeeId: '$_id', employeeName: { $ifNull: [{ $arrayElemAt: ['$user.name', 0] }, 'Unknown'] }, invoiceCount: 1, grandTotalPaise: 1 } },
      { $sort: { grandTotalPaise: -1 } },
    ]),
    Sale.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$paymentMethod',
          invoiceCount: { $sum: 1 },
          grandTotalPaise: { $sum: '$grandTotalPaise' },
        },
      },
      { $project: { _id: 0, paymentMethod: '$_id', invoiceCount: 1, grandTotalPaise: 1 } },
      { $sort: { grandTotalPaise: -1 } },
    ]),
  ]);

  return { range: { fromDay, toDay, groupBy }, byPeriod, byEmployee, byPaymentMethod };
};

export const gstReport = async (user, { shopId, from, to } = {}) => {
  const shopIds = await resolveShopIds(user, shopId);
  const { start, end, fromDay, toDay } = getRange(from, to);

  const byRate = await Sale.aggregate([
    { $match: { shopId: { $in: shopIds }, createdAt: { $gte: start, $lte: end } } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.gstRatePercent',
        taxablePaise: { $sum: '$items.taxablePaise' },
        cgstPaise: { $sum: '$items.cgstPaise' },
        sgstPaise: { $sum: '$items.sgstPaise' },
        lineTotalPaise: { $sum: '$items.lineTotalPaise' },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        gstRatePercent: '$_id',
        taxablePaise: 1,
        cgstPaise: 1,
        sgstPaise: 1,
        totalGstPaise: { $add: ['$cgstPaise', '$sgstPaise'] },
        lineTotalPaise: 1,
      },
    },
  ]);

  return { range: { fromDay, toDay }, byRate };
};

export const medicineMovementReport = async (user, { shopId, from, to } = {}) => {
  const shopIds = await resolveShopIds(user, shopId);
  const { start, end, fromDay, toDay } = getRange(from, to);

  const [topSelling, slowMoving] = await Promise.all([
    Sale.aggregate([
      { $match: { shopId: { $in: shopIds }, createdAt: { $gte: start, $lte: end } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.medicineId',
          medicineName: { $first: '$items.medicineName' },
          quantitySold: { $sum: '$items.quantity' },
          revenuePaise: { $sum: '$items.lineTotalPaise' },
        },
      },
      { $sort: { quantitySold: -1 } },
      { $limit: 50 },
      { $project: { _id: 0, medicineId: '$_id', medicineName: 1, quantitySold: 1, revenuePaise: 1 } },
    ]),
    Inventory.aggregate([
      {
        $match: {
          shopId: { $in: shopIds },
          isActive: true,
          availableQuantity: { $gt: 0 },
          expiryDate: { $gte: startOfTodayKolkata() },
        },
      },
      { $group: { _id: '$medicineId', availableQuantity: { $sum: '$availableQuantity' } } },
      {
        $lookup: {
          from: 'sales',
          let: { medId: '$_id' },
          pipeline: [
            { $match: { shopId: { $in: shopIds }, createdAt: { $gte: start, $lte: end } } },
            { $project: { items: 1 } },
            { $unwind: '$items' },
            { $match: { $expr: { $eq: ['$items.medicineId', '$$medId'] } } },
            { $group: { _id: null, sold: { $sum: '$items.quantity' } } },
          ],
          as: 'salesAgg',
        },
      },
      { $lookup: { from: 'medicines', localField: '_id', foreignField: '_id', as: 'med' } },
      {
        $project: {
          _id: 0,
          medicineId: '$_id',
          medicineName: { $ifNull: [{ $arrayElemAt: ['$med.medicineName', 0] }, 'Unknown'] },
          availableQuantity: 1,
          quantitySold: { $ifNull: [{ $arrayElemAt: ['$salesAgg.sold', 0] }, 0] },
        },
      },
      { $sort: { quantitySold: 1, availableQuantity: -1 } },
      { $limit: 50 },
    ]),
  ]);

  return { range: { fromDay, toDay }, topSelling, slowMoving };
};

export const stockValuationReport = async (user, { shopId } = {}) => {
  const shopIds = await resolveShopIds(user, shopId);
  const today = startOfTodayKolkata();

  const rows = await Inventory.aggregate([
    { $match: { shopId: { $in: shopIds }, isActive: true, availableQuantity: { $gt: 0 } } },
    {
      $group: {
        _id: { $cond: [{ $lt: ['$expiryDate', today] }, 'expired', 'active'] },
        batchCount: { $sum: 1 },
        totalUnits: { $sum: '$availableQuantity' },
        purchaseValuePaise: { $sum: { $multiply: ['$availableQuantity', '$purchasePricePaise'] } },
        sellingValuePaise: { $sum: { $multiply: ['$availableQuantity', '$sellingPricePaise'] } },
      },
    },
    { $project: { _id: 0, category: '$_id', batchCount: 1, totalUnits: 1, purchaseValuePaise: 1, sellingValuePaise: 1 } },
  ]);

  const active = rows.find((r) => r.category === 'active') || { category: 'active', batchCount: 0, totalUnits: 0, purchaseValuePaise: 0, sellingValuePaise: 0 };
  const expired = rows.find((r) => r.category === 'expired') || { category: 'expired', batchCount: 0, totalUnits: 0, purchaseValuePaise: 0, sellingValuePaise: 0 };

  return { active, expired };
};

export const writeOffsReport = async (user, { shopId, from, to, page = 1, limit = 20 } = {}) => {
  const shopIds = await resolveShopIds(user, shopId);
  const { start, end, fromDay, toDay } = getRange(from, to);
  const currentPage = Math.max(Number(page) || 1, 1);
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const [result] = await StockTransaction.aggregate([
    {
      $match: {
        shopId: { $in: shopIds },
        transactionType: { $in: ['EXPIRY', 'DAMAGE'] },
        createdAt: { $gte: start, $lte: end },
      },
    },
    { $lookup: { from: 'inventories', localField: 'inventoryId', foreignField: '_id', as: 'batch' } },
    { $lookup: { from: 'medicines', localField: 'medicineId', foreignField: '_id', as: 'med' } },
    {
      $project: {
        _id: 0,
        transactionType: 1,
        medicineId: 1,
        medicineName: { $ifNull: [{ $arrayElemAt: ['$med.medicineName', 0] }, 'Unknown'] },
        batchNumber: 1,
        quantityWrittenOff: { $abs: '$quantityChange' },
        purchasePricePaise: { $ifNull: [{ $arrayElemAt: ['$batch.purchasePricePaise', 0] }, 0] },
        writeOffValuePaise: {
          $multiply: [{ $abs: '$quantityChange' }, { $ifNull: [{ $arrayElemAt: ['$batch.purchasePricePaise', 0] }, 0] }],
        },
        reason: 1,
        createdAt: 1,
      },
    },
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        items: [{ $skip: (currentPage - 1) * cappedLimit }, { $limit: cappedLimit }],
        totals: [{ $group: { _id: null, total: { $sum: 1 }, totalValuePaise: { $sum: '$writeOffValuePaise' } } }],
      },
    },
  ]);

  const summary = result?.totals?.[0] || { total: 0, totalValuePaise: 0 };
  return {
    range: { fromDay, toDay },
    totalValuePaise: summary.totalValuePaise,
    items: result?.items || [],
    pagination: { page: currentPage, limit: cappedLimit, total: summary.total, pages: Math.ceil(summary.total / cappedLimit) },
  };
};

export const verificationDiscrepanciesReport = async (user, { shopId, from, to } = {}) => {
  const shopIds = await resolveShopIds(user, shopId);
  const { start, end, fromDay, toDay } = getRange(from, to);

  const match = { shopId: { $in: shopIds }, status: 'approved', decidedAt: { $gte: start, $lte: end } };

  const [byMedicine, byCounter] = await Promise.all([
    StockVerification.aggregate([
      { $match: match },
      { $unwind: '$lines' },
      { $match: { 'lines.variance': { $ne: 0 } } },
      {
        $group: {
          _id: '$lines.medicineId',
          medicineName: { $first: '$lines.medicineName' },
          varianceCount: { $sum: 1 },
          netVarianceUnits: { $sum: '$lines.variance' },
          netVarianceValuePaise: { $sum: '$lines.varianceValuePaise' },
        },
      },
      { $project: { _id: 0, medicineId: '$_id', medicineName: 1, varianceCount: 1, netVarianceUnits: 1, netVarianceValuePaise: 1 } },
      { $sort: { varianceCount: -1 } },
    ]),
    StockVerification.aggregate([
      { $match: match },
      { $unwind: '$lines' },
      { $match: { 'lines.variance': { $ne: 0 } } },
      {
        $group: {
          _id: '$startedBy',
          varianceCount: { $sum: 1 },
          netVarianceUnits: { $sum: '$lines.variance' },
          netVarianceValuePaise: { $sum: '$lines.varianceValuePaise' },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      {
        $project: {
          _id: 0,
          userId: '$_id',
          userName: { $ifNull: [{ $arrayElemAt: ['$user.name', 0] }, 'Unknown'] },
          varianceCount: 1,
          netVarianceUnits: 1,
          netVarianceValuePaise: 1,
        },
      },
      { $sort: { varianceCount: -1 } },
    ]),
  ]);

  return { range: { fromDay, toDay }, byMedicine, byCounter };
};

export const purchasingReport = async (user, { shopId, from, to, page = 1, limit = 20 } = {}) => {
  const shopIds = await resolveShopIds(user, shopId);
  const { start, end, fromDay, toDay } = getRange(from, to);

  const [orders, history] = await Promise.all([PurchaseOrder.aggregate([
    { $match: { shopId: { $in: shopIds }, createdAt: { $gte: start, $lte: end } } },
    {
      $lookup: {
        from: 'goodsreceipts',
        let: { oid: '$_id' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$orderId', '$$oid'] }, { $eq: ['$status', 'confirmed'] }] } } },
          { $sort: { createdAt: 1 } },
        ],
        as: 'receipts',
      },
    },
    { $lookup: { from: 'users', localField: 'distributorId', foreignField: '_id', as: 'dist' } },
    {
      $project: {
        distributorId: 1,
        distributorName: { $ifNull: [{ $arrayElemAt: ['$dist.name', 0] }, 'Unknown'] },
        orderedQuantity: { $sum: '$items.orderedQuantity' },
        acceptedQuantity: { $sum: '$items.acceptedQuantity' },
        createdAt: 1,
        expectedDeliveryDate: 1,
        firstReceiptAt: { $arrayElemAt: ['$receipts.createdAt', 0] },
        lastReceiptAt: { $arrayElemAt: ['$receipts.createdAt', -1] },
        status: 1,
        receiptLines: {
          $reduce: {
            input: '$receipts.lines',
            initialValue: [],
            in: { $concatArrays: ['$$value', '$$this'] },
          },
        },
      },
    },
    {
      $project: {
        distributorId: 1,
        distributorName: 1,
        status: 1,
        lastReceiptAt: 1,
        orderedQuantity: 1,
        acceptedQuantity: 1,
        rejectedQuantity: { $sum: '$receiptLines.rejectedQuantity' },
        shortQuantity: { $sum: '$receiptLines.shortQuantity' },
        deliveryHours: {
          $cond: [
            { $ne: ['$firstReceiptAt', null] },
            { $divide: [{ $subtract: ['$firstReceiptAt', '$createdAt'] }, 3600000] },
            null,
          ],
        },
        deliveredOnTime: {
          $cond: [
            { $and: [{ $eq: ['$status', 'received'] }, { $ne: ['$lastReceiptAt', null] }, { $ne: ['$expectedDeliveryDate', null] }] },
            { $lte: ['$lastReceiptAt', '$expectedDeliveryDate'] },
            null,
          ],
        },
      },
    },
    {
      $group: {
        _id: '$distributorId',
        distributorName: { $first: '$distributorName' },
        orderCount: { $sum: 1 },
        orderedQuantity: { $sum: '$orderedQuantity' },
        acceptedQuantity: { $sum: '$acceptedQuantity' },
        rejectedQuantity: { $sum: '$rejectedQuantity' },
        shortQuantity: { $sum: '$shortQuantity' },
        avgDeliveryHours: { $avg: '$deliveryHours' },
        deliveredOrderCount: { $sum: { $cond: [{ $eq: ['$status', 'received'] }, 1, 0] } },
        onTimeDeliveryCount: { $sum: { $cond: [{ $eq: ['$deliveredOnTime', true] }, 1, 0] } },
      },
    },
    {
      $project: {
        _id: 0,
        distributorId: '$_id',
        distributorName: 1,
        orderCount: 1,
        orderedQuantity: 1,
        acceptedQuantity: 1,
        rejectedQuantity: 1,
        shortQuantity: 1,
        avgDeliveryHours: { $cond: [{ $ne: ['$avgDeliveryHours', null] }, { $round: ['$avgDeliveryHours', 1] }, null] },
        deliveredOrderCount: 1,
        onTimeDeliveryCount: 1,
      },
    },
    { $sort: { orderCount: -1 } },
  ]), purchaseHistoryPage(shopIds, start, end, page, limit)]);
  return { range: { fromDay, toDay }, distributors: orders, orders: history };
};

const purchaseHistoryPage = async (shopIds, start, end, page = 1, limit = 20) => {
  const currentPage = Math.max(Number(page) || 1, 1);
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [result] = await PurchaseOrder.aggregate([
    { $match: { shopId: { $in: shopIds }, createdAt: { $gte: start, $lte: end } } },
    { $lookup: { from: 'goodsreceipts', let: { orderId: '$_id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$orderId', '$$orderId'] }, { $eq: ['$status', 'confirmed'] }] } } }, { $sort: { createdAt: 1 } }], as: 'receipts' } },
    { $lookup: { from: 'users', localField: 'distributorId', foreignField: '_id', as: 'distributor' } },
    { $project: {
      _id: 0,
      orderId: '$_id',
      orderNumber: 1,
      distributorId: 1,
      distributorName: { $ifNull: [{ $arrayElemAt: ['$distributor.name', 0] }, 'Unknown'] },
      status: 1,
      orderedQuantity: { $sum: '$items.orderedQuantity' },
      acceptedQuantity: { $sum: '$items.acceptedQuantity' },
      expectedDeliveryDate: 1,
      firstReceiptAt: { $arrayElemAt: ['$receipts.createdAt', 0] },
      lastReceiptAt: { $arrayElemAt: ['$receipts.createdAt', -1] },
      receiptStatuses: '$receipts.status',
    } },
    { $sort: { orderId: -1 } },
    { $facet: {
      items: [{ $skip: (currentPage - 1) * cappedLimit }, { $limit: cappedLimit }],
      total: [{ $count: 'count' }],
    } },
  ]);
  const total = result?.total?.[0]?.count || 0;
  return { items: result?.items || [], pagination: { page: currentPage, limit: cappedLimit, total, pages: Math.ceil(total / cappedLimit) } };
};
