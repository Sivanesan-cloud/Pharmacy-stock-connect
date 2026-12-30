import mongoose from 'mongoose';
import PurchaseOrder from '../models/PurchaseOrder.js';
import Shipment from '../models/Shipment.js';
import GoodsReceipt from '../models/GoodsReceipt.js';
import Inventory from '../models/Inventory.js';
import Shop from '../models/Shop.js';
import Counter from '../models/Counter.js';
import ApiError from '../utils/ApiError.js';
import { ROLES } from '../utils/constants.js';
import { financialYear, startOfTodayKolkata, todayKolkataDateString } from '../utils/dates.js';
import { canAccessShop } from './shopAccessService.js';
import { recordTransaction } from './stockLedgerService.js';
import { notifyShop, notifyUsers } from './notificationService.js';
import { evaluateLowStock } from './alertService.js';
import { emitToShop } from '../sockets/socketService.js';
import { logAudit } from './auditService.js';

export const createOrderFromAcceptedQuotation = async (session, quotation, purchaseRequest) => {
  const existing = await PurchaseOrder.findOne({ quotationId: quotation._id }).session(session);
  if (existing) return existing;

  const prItemMap = new Map((purchaseRequest.items || []).map((i) => [String(i.medicineId), i]));
  const orderItems = quotation.items
    .filter((qi) => qi.availableQuantity > 0)
    .map((qi) => {
      const prItem = prItemMap.get(String(qi.medicineId));
      return {
        medicineId: qi.medicineId,
        medicineName: prItem?.medicineName || 'Medicine',
        brandName: prItem?.brandName || '',
        strength: prItem?.strength || '',
        dosageForm: prItem?.dosageForm || '',
        orderedQuantity: qi.availableQuantity,
        unitPricePaise: qi.unitPricePaise,
        gstRatePercent: qi.gstRatePercent,
        dispatchedQuantity: 0,
        acceptedQuantity: 0,
      };
    });

  const fy = financialYear();
  const counter = await Counter.findOneAndUpdate(
    { _id: `po:${quotation.shopId}:${fy}` },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session, setDefaultsOnInsert: true }
  );
  const orderNumber = `PO-${fy}-${String(counter.seq).padStart(6, '0')}`;

  const [order] = await PurchaseOrder.create(
    [
      {
        orderNumber,
        shopId: quotation.shopId,
        requestId: quotation.requestId,
        quotationId: quotation._id,
        distributorId: quotation.distributorId,
        agentId: quotation.agentId,
        expectedDeliveryDate: quotation.deliveryDate || null,
        items: orderItems,
        status: 'placed',
      },
    ],
    { session }
  );
  return order;
};

const getAccessibleShopOr404 = async (user, shopId) => {
  const shop = await Shop.findById(shopId);
  if (!shop || !canAccessShop(user, shop)) throw new ApiError(404, 'Shop not found');
  return shop;
};

export const listShopOrders = async (user, shopId, { status, page = 1, limit = 20 } = {}) => {
  const shop = await getAccessibleShopOr404(user, shopId);
  const q = { shopId: shop._id };
  if (status) q.status = status;

  const currentPage = Math.max(Number(page) || 1, 1);
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [items, total] = await Promise.all([
    PurchaseOrder.find(q)
      .populate('distributorId', 'name email')
      .sort({ createdAt: -1 })
      .skip((currentPage - 1) * cappedLimit)
      .limit(cappedLimit),
    PurchaseOrder.countDocuments(q),
  ]);
  return {
    items,
    pagination: { page: currentPage, limit: cappedLimit, total, pages: Math.ceil(total / cappedLimit) },
  };
};

export const listDistributorOrders = async (user, { status, page = 1, limit = 20 } = {}) => {
  const q = { distributorId: user._id };
  if (status) q.status = status;

  const currentPage = Math.max(Number(page) || 1, 1);
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [items, total] = await Promise.all([
    PurchaseOrder.find(q)
      .populate('shopId', 'shopName address.city')
      .sort({ createdAt: -1 })
      .skip((currentPage - 1) * cappedLimit)
      .limit(cappedLimit),
    PurchaseOrder.countDocuments(q),
  ]);
  return {
    items,
    pagination: { page: currentPage, limit: cappedLimit, total, pages: Math.ceil(total / cappedLimit) },
  };
};

export const getOrderById = async (user, id) => {
  const order = await PurchaseOrder.findById(id)
    .populate('shopId', 'shopName address.city')
    .populate('distributorId', 'name email');
  if (!order) throw new ApiError(404, 'Order not found');

  if (user.role === ROLES.DISTRIBUTOR) {
    if (String(order.distributorId?._id || order.distributorId) !== String(user._id)) {
      throw new ApiError(404, 'Order not found');
    }
    const shipments = await Shipment.find({ orderId: order._id }).sort({ createdAt: -1 });
    return { order, shipments };
  }

  const shop = await Shop.findById(order.shopId?._id || order.shopId);
  if (!shop || !canAccessShop(user, shop)) throw new ApiError(404, 'Order not found');

  const shipments = await Shipment.find({ orderId: order._id }).sort({ createdAt: -1 });
  return { order, shipments };
};

export const dispatchShipment = async (user, orderId, { lines }) => {
  const order = await PurchaseOrder.findById(orderId);
  if (!order || String(order.distributorId) !== String(user._id)) {
    throw new ApiError(404, 'Order not found');
  }
  if (!['placed', 'dispatched', 'partially_received'].includes(order.status)) {
    throw new ApiError(409, 'Order cannot be dispatched in its current status');
  }

  const seen = new Set();
  for (const line of lines) {
    const idStr = String(line.medicineId);
    if (seen.has(idStr)) throw new ApiError(400, 'Duplicate medicine in shipment');
    seen.add(idStr);
  }

  const session = await mongoose.startSession();
  try {
    let shipment;
    await session.withTransaction(async () => {
      const freshOrder = await PurchaseOrder.findOne({
        _id: order._id,
        status: { $in: ['placed', 'dispatched', 'partially_received'] },
      }).session(session);
      if (!freshOrder) throw new ApiError(409, 'Order cannot be dispatched in its current status');

      const itemMap = new Map(freshOrder.items.map((i) => [String(i.medicineId), i]));
      for (const line of lines) {
        const item = itemMap.get(String(line.medicineId));
        if (!item) throw new ApiError(400, 'Shipment contains a medicine not in this order');
        const outstanding = item.orderedQuantity - item.dispatchedQuantity;
        if (line.quantity > outstanding) {
          throw new ApiError(409, `Dispatched quantity exceeds outstanding quantity for ${item.medicineName}`);
        }
        item.dispatchedQuantity += line.quantity;
      }

      if (freshOrder.status === 'placed' || freshOrder.status === 'partially_received') {
        freshOrder.status = 'dispatched';
      }
      await freshOrder.save({ session });

      [shipment] = await Shipment.create(
        [
          {
            orderId: freshOrder._id,
            shopId: freshOrder.shopId,
            distributorId: user._id,
            lines,
            dispatchedBy: user._id,
            dispatchedAt: new Date(),
            status: 'dispatched',
          },
        ],
        { session }
      );
    });

    try {
      await notifyShop(order.shopId, {
        type: 'SHIPMENT_DISPATCHED',
        severity: 'info',
        title: 'Shipment dispatched',
        message: `A shipment for order ${order.orderNumber} has been dispatched.`,
        data: { orderId: String(order._id), shipmentId: String(shipment._id), orderNumber: order.orderNumber },
      });
    } catch (error) {
      console.error('Post-dispatch notification error:', error.message);
    }

    return shipment;
  } finally {
    await session.endSession();
  }
};

export const recordReceipt = async (user, shipmentId, { lines }, idempotencyKey) => {
  if (!idempotencyKey) throw new ApiError(400, 'Idempotency-Key header is required');

  const shipment = await Shipment.findById(shipmentId);
  if (!shipment) throw new ApiError(404, 'Shipment not found');
  const shop = await getAccessibleShopOr404(user, shipment.shopId);
  if (!shop.isActive) throw new ApiError(409, 'Shop is inactive');

  const prior = await GoodsReceipt.findOne({ shopId: shipment.shopId, idempotencyKey });
  if (prior) return { receipt: prior, replayed: true };

  if (shipment.status !== 'dispatched') {
    throw new ApiError(409, 'Shipment already has a pending or confirmed receipt');
  }

  const shippedMap = new Map(shipment.lines.map((l) => [String(l.medicineId), l.quantity]));
  const batchSeen = new Set();
  const receivedByMed = new Map();

  for (const line of lines) {
    const medStr = String(line.medicineId);
    if (!shippedMap.has(medStr)) {
      throw new ApiError(400, 'Receipt contains a medicine not in this shipment');
    }
    const batchKey = `${medStr}:${line.batchNumber.trim().toUpperCase()}`;
    if (batchSeen.has(batchKey)) {
      throw new ApiError(400, 'Duplicate batch number for the same medicine in receipt');
    }
    batchSeen.add(batchKey);

    if (line.acceptedQuantity + line.rejectedQuantity !== line.receivedQuantity) {
      throw new ApiError(400, 'acceptedQuantity + rejectedQuantity must equal receivedQuantity');
    }
    if (line.acceptedQuantity > 0 && new Date(line.expiryDate) <= startOfTodayKolkata()) {
      throw new ApiError(400, 'Expired batches cannot be accepted');
    }
    if (line.sellingPricePaise > line.mrpPaise) {
      throw new ApiError(400, 'Selling price cannot exceed MRP');
    }
    receivedByMed.set(medStr, (receivedByMed.get(medStr) || 0) + line.receivedQuantity);
  }

  for (const [medStr, recQty] of receivedByMed.entries()) {
    if (recQty > shippedMap.get(medStr)) {
      throw new ApiError(400, 'Received quantity cannot exceed shipped quantity');
    }
  }

  // Compute shortQuantity per medicine (assigned to last line of each medicine)
  const lastIndexByMed = new Map();
  lines.forEach((l, idx) => lastIndexByMed.set(String(l.medicineId), idx));

  const normalizedLines = lines.map((line, idx) => {
    const medStr = String(line.medicineId);
    const shippedQty = shippedMap.get(medStr);
    const totalReceived = receivedByMed.get(medStr) || 0;
    const medShort = shippedQty - totalReceived;
    const isLast = lastIndexByMed.get(medStr) === idx;
    const shortQuantity = isLast ? medShort : 0;

    if ((line.rejectedQuantity > 0 || shortQuantity > 0) && !line.discrepancyReason?.trim()) {
      throw new ApiError(400, 'A discrepancy reason is required for rejected or short quantities');
    }

    return {
      medicineId: line.medicineId,
      batchNumber: line.batchNumber.trim().toUpperCase(),
      expiryDate: new Date(line.expiryDate),
      receivedQuantity: line.receivedQuantity,
      acceptedQuantity: line.acceptedQuantity,
      rejectedQuantity: line.rejectedQuantity,
      shortQuantity,
      mrpPaise: line.mrpPaise,
      sellingPricePaise: line.sellingPricePaise,
      discrepancyReason: line.discrepancyReason?.trim(),
    };
  });

  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const updatedShipment = await Shipment.findOneAndUpdate(
        { _id: shipment._id, status: 'dispatched' },
        { $set: { status: 'receipt_pending' } },
        { new: true, session }
      );
      if (!updatedShipment) {
        throw new ApiError(409, 'Shipment already has a pending or confirmed receipt');
      }

      [created] = await GoodsReceipt.create(
        [
          {
            orderId: shipment.orderId,
            shipmentId: shipment._id,
            shopId: shipment.shopId,
            idempotencyKey,
            lines: normalizedLines,
            status: 'pending',
            receivedBy: user._id,
          },
        ],
        { session }
      );
    });

    try {
      await notifyShop(
        shipment.shopId,
        {
          type: 'RECEIPT_PENDING_CONFIRMATION',
          severity: 'warning',
          title: 'Receipt pending confirmation',
          message: 'A delivery receipt has been recorded and needs owner confirmation.',
          data: { orderId: String(shipment.orderId), receiptId: String(created._id) },
        },
        { ownerOnly: true }
      );
    } catch (error) {
      console.error('Post-receipt notification error:', error.message);
    }

    return { receipt: created, replayed: false };
  } catch (error) {
    if (error?.code === 11000) {
      const raced = await GoodsReceipt.findOne({ shopId: shipment.shopId, idempotencyKey });
      if (raced) return { receipt: raced, replayed: true };
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

export const listOrderReceipts = async (user, orderId) => {
  const order = await PurchaseOrder.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  await getAccessibleShopOr404(user, order.shopId);
  return GoodsReceipt.find({ orderId: order._id }).sort({ createdAt: -1 });
};

export const confirmReceipt = async (user, receiptId, { priceOverrides = [], decisionNote } = {}) => {
  const existing = await GoodsReceipt.findById(receiptId);
  if (!existing) throw new ApiError(404, 'Receipt not found');
  await getAccessibleShopOr404(user, existing.shopId);

  const session = await mongoose.startSession();
  try {
    let confirmedReceipt;
    let affectedMedIds = [];

    await session.withTransaction(async () => {
      const receipt = await GoodsReceipt.findOneAndUpdate(
        { _id: receiptId, status: 'pending' },
        { $set: { status: 'confirmed', confirmedBy: user._id, ...(decisionNote && { decisionNote }) } },
        { new: true, session }
      );
      if (!receipt) throw new ApiError(409, 'Receipt has already been processed');

      if (priceOverrides.length) {
        const overrideMap = new Map(
          priceOverrides.map((p) => [`${String(p.medicineId)}:${p.batchNumber.trim().toUpperCase()}`, p])
        );
        for (const line of receipt.lines) {
          const ov = overrideMap.get(`${String(line.medicineId)}:${line.batchNumber}`);
          if (ov) {
            if (ov.mrpPaise !== undefined) line.mrpPaise = ov.mrpPaise;
            if (ov.sellingPricePaise !== undefined) line.sellingPricePaise = ov.sellingPricePaise;
            if (line.sellingPricePaise > line.mrpPaise) {
              throw new ApiError(400, 'Selling price cannot exceed MRP');
            }
          }
        }
        await receipt.save({ session });
      }

      const order = await PurchaseOrder.findById(receipt.orderId).session(session);
      const orderItemMap = new Map(order.items.map((i) => [String(i.medicineId), i]));
      const medIdsSet = new Set();

      for (const line of receipt.lines) {
        if (line.acceptedQuantity > 0) {
          if (new Date(line.expiryDate) <= startOfTodayKolkata()) {
            throw new ApiError(400, 'Expired batches cannot be accepted');
          }
          medIdsSet.add(String(line.medicineId));
          const orderItem = orderItemMap.get(String(line.medicineId));

          const existingBatch = await Inventory.findOne({
            shopId: receipt.shopId,
            medicineId: line.medicineId,
            batchNumber: line.batchNumber,
          }).session(session);

          let updatedBatch;
          let previousStock = 0;

          if (existingBatch) {
            const sameExpiry =
              todayKolkataDateString(existingBatch.expiryDate) === todayKolkataDateString(line.expiryDate);
            if (!existingBatch.isActive || !sameExpiry || existingBatch.mrpPaise !== line.mrpPaise) {
              throw new ApiError(
                409,
                `Batch ${line.batchNumber} conflicts with existing active status, expiry date, or MRP`
              );
            }
            previousStock = existingBatch.availableQuantity;
            updatedBatch = await Inventory.findOneAndUpdate(
              { _id: existingBatch._id },
              { $inc: { availableQuantity: line.acceptedQuantity } },
              { new: true, session }
            );
          } else {
            [updatedBatch] = await Inventory.create(
              [
                {
                  shopId: receipt.shopId,
                  medicineId: line.medicineId,
                  batchNumber: line.batchNumber,
                  expiryDate: line.expiryDate,
                  purchasePricePaise: orderItem?.unitPricePaise ?? 0,
                  mrpPaise: line.mrpPaise,
                  sellingPricePaise: line.sellingPricePaise,
                  availableQuantity: line.acceptedQuantity,
                  isActive: true,
                },
              ],
              { session }
            );
          }

          await recordTransaction(session, {
            shopId: receipt.shopId,
            medicineId: line.medicineId,
            inventoryId: updatedBatch._id,
            batchNumber: updatedBatch.batchNumber,
            transactionType: 'PURCHASE',
            quantityChange: line.acceptedQuantity,
            previousStock,
            newStock: updatedBatch.availableQuantity,
            referenceId: receipt._id,
            performedBy: user._id,
            reason: `PO ${order.orderNumber}`,
          });
        }
      }

      // Update order item quantities & status
      const acceptedByMed = new Map();
      const unacceptedByMed = new Map();
      for (const line of receipt.lines) {
        const m = String(line.medicineId);
        acceptedByMed.set(m, (acceptedByMed.get(m) || 0) + line.acceptedQuantity);
        unacceptedByMed.set(m, (unacceptedByMed.get(m) || 0) + line.rejectedQuantity + line.shortQuantity);
      }

      for (const item of order.items) {
        const m = String(item.medicineId);
        if (acceptedByMed.has(m)) item.acceptedQuantity += acceptedByMed.get(m);
        if (unacceptedByMed.has(m)) {
          item.dispatchedQuantity = Math.max(item.acceptedQuantity, item.dispatchedQuantity - unacceptedByMed.get(m));
        }
      }

      const allReceived = order.items.every((i) => i.acceptedQuantity >= i.orderedQuantity);
      const anyAccepted = order.items.some((i) => i.acceptedQuantity > 0);
      const anyInFlight = order.items.some((i) => i.dispatchedQuantity > i.acceptedQuantity);

      if (allReceived) order.status = 'received';
      else if (anyAccepted) order.status = 'partially_received';
      else if (anyInFlight) order.status = 'dispatched';
      else order.status = 'placed';

      await order.save({ session });
      await Shipment.updateOne({ _id: receipt.shipmentId }, { $set: { status: 'received' } }, { session });

      confirmedReceipt = receipt;
      affectedMedIds = [...medIdsSet];

      await logAudit(
        {
          actorId: user._id,
          actorRole: user.role,
          action: 'RECEIPT_CONFIRMED',
          entityType: 'GoodsReceipt',
          entityId: receipt._id,
          shopId: receipt.shopId,
          before: { status: 'pending' },
          after: { status: 'confirmed', orderStatus: order.status, decisionNote: decisionNote || null },
        },
        session
      );
    });

    try {
      for (const mid of affectedMedIds) {
        await evaluateLowStock(confirmedReceipt.shopId, mid);
      }
      if (affectedMedIds.length) {
        emitToShop(String(confirmedReceipt.shopId), 'inventory:changed', {
          shopId: String(confirmedReceipt.shopId),
          medicineIds: affectedMedIds,
        });
      }
      await notifyUsers([confirmedReceipt.receivedBy], {
        shopId: confirmedReceipt.shopId,
        type: 'RECEIPT_CONFIRMED',
        severity: 'info',
        title: 'Delivery receipt confirmed',
        message: 'Your recorded delivery receipt was confirmed and stock has been updated.',
        data: { orderId: String(confirmedReceipt.orderId), receiptId: String(confirmedReceipt._id) },
      });
    } catch (error) {
      console.error('Post-confirm receipt alert error:', error.message);
    }

    return confirmedReceipt;
  } finally {
    await session.endSession();
  }
};

export const rejectReceipt = async (user, receiptId, { decisionNote }) => {
  const existing = await GoodsReceipt.findById(receiptId);
  if (!existing) throw new ApiError(404, 'Receipt not found');
  await getAccessibleShopOr404(user, existing.shopId);

  const session = await mongoose.startSession();
  try {
    let rejected;
    await session.withTransaction(async () => {
      rejected = await GoodsReceipt.findOneAndUpdate(
        { _id: receiptId, status: 'pending' },
        { $set: { status: 'rejected', confirmedBy: user._id, decisionNote } },
        { new: true, session }
      );
      if (!rejected) throw new ApiError(409, 'Receipt has already been processed');

      await Shipment.updateOne(
        { _id: rejected.shipmentId, status: 'receipt_pending' },
        { $set: { status: 'dispatched' } },
        { session }
      );
      await logAudit(
        {
          actorId: user._id,
          actorRole: user.role,
          action: 'RECEIPT_REJECTED',
          entityType: 'GoodsReceipt',
          entityId: rejected._id,
          shopId: rejected.shopId,
          before: { status: 'pending' },
          after: { status: 'rejected', decisionNote },
        },
        session
      );
    });

    try {
      await notifyUsers([rejected.receivedBy], {
        shopId: rejected.shopId,
        type: 'RECEIPT_REJECTED',
        severity: 'warning',
        title: 'Delivery receipt rejected',
        message: `Your delivery receipt was rejected. Note: ${decisionNote}`,
        data: { orderId: String(rejected.orderId), receiptId: String(rejected._id) },
      });
    } catch (error) {
      console.error('Post-reject receipt notification error:', error.message);
    }

    return rejected;
  } finally {
    await session.endSession();
  }
};

export const cancelOrder = async (user, orderId, { cancelReason }) => {
  const order = await PurchaseOrder.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  await getAccessibleShopOr404(user, order.shopId);

  if (await Shipment.exists({ orderId: order._id })) {
    throw new ApiError(409, 'Cannot cancel an order that already has shipments');
  }

  const updated = await PurchaseOrder.findOneAndUpdate(
    { _id: order._id, status: 'placed' },
    { $set: { status: 'cancelled', cancelReason } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'Only placed orders with no shipments can be cancelled');

  await logAudit({
    actorId: user._id,
    actorRole: user.role,
    action: 'ORDER_CANCELLED',
    entityType: 'PurchaseOrder',
    entityId: updated._id,
    shopId: updated.shopId,
    before: { status: 'placed' },
    after: { status: 'cancelled', cancelReason },
  }).catch(() => {});

  try {
    await notifyUsers([updated.distributorId], {
      shopId: updated.shopId,
      type: 'ORDER_CANCELLED',
      severity: 'warning',
      title: 'Order cancelled',
      message: `Order ${updated.orderNumber} was cancelled: ${cancelReason}`,
      data: { orderId: String(updated._id) },
    });
  } catch (error) {
    console.error('Post-cancel order notification error:', error.message);
  }

  return updated;
};

export const closeOrder = async (user, orderId, { closeReason }) => {
  const order = await PurchaseOrder.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  await getAccessibleShopOr404(user, order.shopId);

  if (await Shipment.exists({ orderId: order._id, status: { $in: ['dispatched', 'receipt_pending'] } })) {
    throw new ApiError(409, 'Cannot close an order while a shipment is open');
  }

  const updated = await PurchaseOrder.findOneAndUpdate(
    { _id: order._id, status: 'partially_received' },
    { $set: { status: 'closed', closeReason } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'Only partially received orders with no open shipments can be closed');

  await logAudit({
    actorId: user._id,
    actorRole: user.role,
    action: 'ORDER_CLOSED',
    entityType: 'PurchaseOrder',
    entityId: updated._id,
    shopId: updated.shopId,
    before: { status: 'partially_received' },
    after: { status: 'closed', closeReason },
  }).catch(() => {});

  try {
    await notifyUsers([updated.distributorId], {
      shopId: updated.shopId,
      type: 'ORDER_CLOSED',
      severity: 'info',
      title: 'Order closed',
      message: `Order ${updated.orderNumber} was closed: ${closeReason}`,
      data: { orderId: String(updated._id) },
    });
  } catch (error) {
    console.error('Post-close order notification error:', error.message);
  }

  return updated;
};
