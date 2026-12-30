import mongoose from 'mongoose';
import Quotation from '../models/Quotation.js';
import PurchaseRequest from '../models/PurchaseRequest.js';
import Shop from '../models/Shop.js';
import Medicine from '../models/Medicine.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { ROLES } from '../utils/constants.js';
import { endOfDayKolkata } from '../utils/dates.js';
import { canAccessShop } from './shopAccessService.js';
import { notifyShop, notifyUsers } from './notificationService.js';
import { createOrderFromAcceptedQuotation } from './orderService.js';
import { logAudit } from './auditService.js';

const enforceExpiry = async (quotations) => {
  const now = new Date();
  const expiredIds = [];
  for (const q of quotations) {
    if (q.status === 'submitted' && now > endOfDayKolkata(q.validUntil)) {
      q.status = 'expired';
      expiredIds.push(q._id);
    }
  }
  if (expiredIds.length) {
    await Quotation.updateMany({ _id: { $in: expiredIds }, status: 'submitted' }, { $set: { status: 'expired' } });
  }
  return quotations;
};

export const submitQuotation = async (user, requestId, { items, deliveryDate, validUntil }) => {
  if (!user.distributorId) {
    throw new ApiError(400, 'Agent must be linked to an active distributor before quoting');
  }
  const distributor = await User.findOne({ _id: user.distributorId, role: ROLES.DISTRIBUTOR, isActive: true }).select('_id');
  if (!distributor) {
    throw new ApiError(400, 'Linked distributor must be active');
  }

  const pr = await PurchaseRequest.findById(requestId);
  if (!pr) throw new ApiError(404, 'Purchase request not found');
  const shop = await Shop.findById(pr.shopId);
  if (!shop || !shop.isActive) throw new ApiError(404, 'Purchase request not found');

  const isSelected = pr.agentIds.some((aid) => String(aid) === String(user._id));
  const isAssigned = shop.assignedAgents.some((aid) => String(aid) === String(user._id));
  if (pr.status === 'draft' || !isSelected || !isAssigned) {
    throw new ApiError(404, 'Purchase request not found');
  }
  if (!['approved', 'quoted'].includes(pr.status)) {
    throw new ApiError(409, 'This purchase request is no longer accepting quotations');
  }

  if (endOfDayKolkata(validUntil) < new Date()) {
    throw new ApiError(400, 'validUntil cannot be in the past');
  }

  const reqItemMap = new Map(pr.items.map((i) => [String(i.medicineId), i]));
  const seen = new Set();
  for (const item of items) {
    const idStr = String(item.medicineId);
    if (seen.has(idStr)) throw new ApiError(400, 'Duplicate medicine in quotation');
    seen.add(idStr);
    const reqItem = reqItemMap.get(idStr);
    if (!reqItem) throw new ApiError(400, 'Quotation contains a medicine not in the purchase request');
    if (item.availableQuantity > reqItem.requestedQuantity) {
      throw new ApiError(400, 'Available quantity cannot exceed requested quantity');
    }
  }

  if (!items.some((i) => i.availableQuantity > 0)) {
    throw new ApiError(400, 'At least one item must have available quantity greater than 0');
  }

  const medicines = await Medicine.find({ _id: { $in: [...seen] } }).select('gstRatePercent');
  const gstMap = new Map(medicines.map((m) => [String(m._id), m.gstRatePercent ?? 12]));

  const calculatedItems = items.map((item) => {
    const gstRatePercent = gstMap.get(String(item.medicineId)) ?? 12;
    const taxablePaise = item.unitPricePaise * item.availableQuantity;
    const gstPaise = Math.round((taxablePaise * gstRatePercent) / 100);
    const lineTotalPaise = taxablePaise + gstPaise;
    return {
      medicineId: item.medicineId,
      unitPricePaise: item.unitPricePaise,
      gstRatePercent,
      availableQuantity: item.availableQuantity,
      taxablePaise,
      gstPaise,
      lineTotalPaise,
    };
  });

  const totals = calculatedItems.reduce(
    (acc, item) => ({
      taxablePaise: acc.taxablePaise + item.taxablePaise,
      gstPaise: acc.gstPaise + item.gstPaise,
      grandTotalPaise: acc.grandTotalPaise + item.lineTotalPaise,
      availableLines: acc.availableLines + (item.availableQuantity > 0 ? 1 : 0),
    }),
    { taxablePaise: 0, gstPaise: 0, grandTotalPaise: 0, availableLines: 0 }
  );

  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      await Quotation.updateMany(
        { requestId: pr._id, agentId: user._id, status: 'submitted' },
        { $set: { status: 'superseded' } },
        { session }
      );

      [created] = await Quotation.create(
        [
          {
            requestId: pr._id,
            shopId: pr.shopId,
            agentId: user._id,
            distributorId: distributor._id,
            items: calculatedItems,
            totals,
            deliveryDate: new Date(deliveryDate),
            validUntil: new Date(validUntil),
            status: 'submitted',
          },
        ],
        { session }
      );

      await PurchaseRequest.updateOne(
        { _id: pr._id, status: 'approved' },
        { $set: { status: 'quoted' } },
        { session }
      );
    });

    try {
      await notifyShop(
        pr.shopId,
        {
          type: 'QUOTATION_SUBMITTED',
          severity: 'info',
          title: 'Quotation received',
          message: `A quotation was submitted for ${pr.requestNumber}.`,
          data: { purchaseRequestId: String(pr._id), quotationId: String(created._id), requestNumber: pr.requestNumber },
        },
        { ownerOnly: true }
      );
    } catch (error) {
      console.error('Post-submit quotation notification error:', error.message);
    }

    return created;
  } finally {
    await session.endSession();
  }
};

export const listQuotationsForRequest = async (user, requestId) => {
  const pr = await PurchaseRequest.findById(requestId);
  if (!pr) throw new ApiError(404, 'Purchase request not found');
  const shop = await Shop.findById(pr.shopId);
  if (!shop || !canAccessShop(user, shop)) throw new ApiError(404, 'Purchase request not found');

  const quotations = await Quotation.find({ requestId: pr._id })
    .populate('agentId', 'name email phone')
    .populate('distributorId', 'name email')
    .sort({ createdAt: -1 });
  await enforceExpiry(quotations);
  return quotations;
};

export const listAgentQuotations = async (user, { status, page = 1, limit = 20 } = {}) => {
  const q = { agentId: user._id };
  if (status) q.status = status;

  const currentPage = Math.max(Number(page) || 1, 1);
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [items, total] = await Promise.all([
    Quotation.find(q)
      .populate('requestId', 'requestNumber status')
      .sort({ createdAt: -1 })
      .skip((currentPage - 1) * cappedLimit)
      .limit(cappedLimit),
    Quotation.countDocuments(q),
  ]);
  await enforceExpiry(items);
  return {
    items,
    pagination: { page: currentPage, limit: cappedLimit, total, pages: Math.ceil(total / cappedLimit) },
  };
};

export const acceptQuotation = async (user, quotationId) => {
  const quotation = await Quotation.findById(quotationId);
  if (!quotation) throw new ApiError(404, 'Quotation not found');
  const shop = await Shop.findById(quotation.shopId);
  if (!shop || !canAccessShop(user, shop)) throw new ApiError(404, 'Quotation not found');

  await enforceExpiry([quotation]);
  if (quotation.status === 'expired') throw new ApiError(409, 'Quotation has expired');
  if (quotation.status !== 'submitted') throw new ApiError(409, 'Only submitted quotations can be accepted');

  const session = await mongoose.startSession();
  try {
    let accepted;
    let updatedPr;
    let createdOrder;
    let rejectedAgentIds = [];

    await session.withTransaction(async () => {
      accepted = await Quotation.findOneAndUpdate(
        { _id: quotation._id, status: 'submitted' },
        { $set: { status: 'accepted' } },
        { new: true, session }
      );
      if (!accepted) throw new ApiError(409, 'Quotation is no longer available for acceptance');

      updatedPr = await PurchaseRequest.findOneAndUpdate(
        { _id: quotation.requestId, status: { $in: ['approved', 'quoted'] } },
        { $set: { status: 'accepted', acceptedQuotationId: accepted._id } },
        { new: true, session }
      );
      if (!updatedPr) throw new ApiError(409, 'Purchase request has already been accepted or cancelled');

      const others = await Quotation.find({
        requestId: quotation.requestId,
        _id: { $ne: accepted._id },
        status: 'submitted',
      })
        .select('agentId')
        .session(session);
      rejectedAgentIds = others.map((o) => o.agentId);

      if (rejectedAgentIds.length) {
        await Quotation.updateMany(
          { requestId: quotation.requestId, _id: { $ne: accepted._id }, status: 'submitted' },
          { $set: { status: 'rejected' } },
          { session }
        );
      }

      createdOrder = await createOrderFromAcceptedQuotation(session, accepted, updatedPr);
      await logAudit(
        {
          actorId: user._id,
          actorRole: user.role,
          action: 'QUOTATION_ACCEPTED',
          entityType: 'Quotation',
          entityId: accepted._id,
          shopId: accepted.shopId,
          before: { status: 'submitted' },
          after: { status: 'accepted', orderId: createdOrder?._id },
        },
        session
      );
    });

    try {
      await notifyUsers([accepted.agentId], {
        shopId: accepted.shopId,
        type: 'QUOTATION_ACCEPTED',
        severity: 'info',
        title: 'Quotation accepted',
        message: `Your quotation for ${updatedPr.requestNumber} was accepted.`,
        data: { purchaseRequestId: String(updatedPr._id), quotationId: String(accepted._id) },
      });
      if (rejectedAgentIds.length) {
        await notifyUsers(rejectedAgentIds, {
          shopId: accepted.shopId,
          type: 'QUOTATION_REJECTED',
          severity: 'info',
          title: 'Quotation not selected',
          message: `Another quotation was selected for ${updatedPr.requestNumber}.`,
          data: { purchaseRequestId: String(updatedPr._id) },
        });
      }
      if (createdOrder) {
        await notifyUsers([createdOrder.distributorId], {
          shopId: createdOrder.shopId,
          type: 'ORDER_PLACED',
          severity: 'info',
          title: 'New purchase order',
          message: `Order ${createdOrder.orderNumber} has been placed.`,
          data: { orderId: String(createdOrder._id), orderNumber: createdOrder.orderNumber },
        });
      }
    } catch (error) {
      console.error('Post-accept quotation notification error:', error.message);
    }

    return { quotation: accepted, purchaseRequest: updatedPr, order: createdOrder };
  } finally {
    await session.endSession();
  }
};

export const rejectQuotation = async (user, quotationId) => {
  const quotation = await Quotation.findById(quotationId);
  if (!quotation) throw new ApiError(404, 'Quotation not found');
  const shop = await Shop.findById(quotation.shopId);
  if (!shop || !canAccessShop(user, shop)) throw new ApiError(404, 'Quotation not found');

  await enforceExpiry([quotation]);
  if (quotation.status === 'expired') throw new ApiError(409, 'Quotation has expired');

  const updated = await Quotation.findOneAndUpdate(
    { _id: quotation._id, status: 'submitted' },
    { $set: { status: 'rejected' } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'Only submitted quotations can be rejected');

  await logAudit({
    actorId: user._id,
    actorRole: user.role,
    action: 'QUOTATION_REJECTED',
    entityType: 'Quotation',
    entityId: updated._id,
    shopId: updated.shopId,
    before: { status: 'submitted' },
    after: { status: 'rejected' },
  }).catch(() => {});

  try {
    await notifyUsers([updated.agentId], {
      shopId: updated.shopId,
      type: 'QUOTATION_REJECTED',
      severity: 'warning',
      title: 'Quotation rejected',
      message: 'Your quotation was rejected by the shop.',
      data: { purchaseRequestId: String(updated.requestId), quotationId: String(updated._id) },
    });
  } catch (error) {
    console.error('Post-reject quotation notification error:', error.message);
  }

  return updated;
};
