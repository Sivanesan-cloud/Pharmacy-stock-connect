import mongoose from 'mongoose';
import PurchaseRequest from '../models/PurchaseRequest.js';
import Shop from '../models/Shop.js';
import Medicine from '../models/Medicine.js';
import User from '../models/User.js';
import Counter from '../models/Counter.js';
import ApiError from '../utils/ApiError.js';
import { ROLES } from '../utils/constants.js';
import { financialYear } from '../utils/dates.js';
import { canAccessShop } from './shopAccessService.js';
import { lowStock } from './inventoryService.js';
import { notifyUsers } from './notificationService.js';
import { logAudit } from './auditService.js';

const getAccessibleShopOr404 = async (user, shopId) => {
  const shop = await Shop.findById(shopId);
  if (!shop || !canAccessShop(user, shop)) throw new ApiError(404, 'Shop not found');
  return shop;
};

const buildItemsSnapshot = async (shopId, rawItems) => {
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 100) {
    throw new ApiError(400, 'Purchase request must have 1 to 100 items');
  }
  const seen = new Set();
  for (const item of rawItems) {
    const idStr = String(item.medicineId);
    if (seen.has(idStr)) throw new ApiError(400, 'Duplicate medicine in purchase request');
    seen.add(idStr);
  }

  const medIds = [...seen];
  const [medicines, lowStockRows] = await Promise.all([
    Medicine.find({ _id: { $in: medIds }, isActive: true }),
    lowStock(shopId),
  ]);

  if (medicines.length !== medIds.length) {
    throw new ApiError(400, 'All medicines must exist and be active');
  }

  const medMap = new Map(medicines.map((m) => [String(m._id), m]));
  const lowMap = new Map(lowStockRows.map((r) => [String(r.medicineId), r]));

  return rawItems.map((item) => {
    const med = medMap.get(String(item.medicineId));
    const low = lowMap.get(String(item.medicineId));
    const suggestedQuantity = low?.suggestedReorderQuantity ?? null;
    return {
      medicineId: med._id,
      medicineName: med.medicineName,
      brandName: med.brandName || '',
      strength: med.strength || '',
      dosageForm: med.dosageForm || '',
      requestedQuantity: item.requestedQuantity,
      suggestedQuantity,
    };
  });
};

const validateAssignedAgents = async (shop, agentIds = []) => {
  const uniqueIds = [...new Set(agentIds.map(String))];
  if (!uniqueIds.length) return [];
  const assignedSet = new Set((shop.assignedAgents || []).map(String));
  const invalid = uniqueIds.filter((id) => !assignedSet.has(id));
  if (invalid.length) throw new ApiError(400, 'All selected agents must be assigned to the shop');

  const activeAgents = await User.find({
    _id: { $in: uniqueIds },
    role: ROLES.AGENT,
    isActive: true,
  }).select('_id');

  if (activeAgents.length !== uniqueIds.length) {
    throw new ApiError(400, 'All selected agents must be active');
  }
  return activeAgents.map((a) => a._id);
};

export const filterRequestForRole = (doc, user) => {
  const plain = doc.toObject ? doc.toObject() : { ...doc };
  if (user.role !== ROLES.AGENT) return plain;

  return {
    _id: plain._id,
    shopId: plain.shopId,
    requestNumber: plain.requestNumber,
    status: plain.status,
    approvedAt: plain.approvedAt,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    items: (plain.items || []).map((item) => ({
      medicineId: item.medicineId,
      medicineName: item.medicineName,
      brandName: item.brandName,
      strength: item.strength,
      dosageForm: item.dosageForm,
      requestedQuantity: item.requestedQuantity,
    })),
  };
};

export const createPurchaseRequest = async (user, { shopId, fromLowStock = false, items = [], agentIds = [] }) => {
  const shop = await getAccessibleShopOr404(user, shopId);
  if (!shop.isActive) throw new ApiError(409, 'Shop is inactive');

  let inputItems = items;
  if (fromLowStock && (!items || !items.length)) {
    const lowRows = await lowStock(shopId);
    if (!lowRows.length) throw new ApiError(400, 'No low-stock medicines found for this shop');
    inputItems = lowRows.slice(0, 100).map((row) => ({
      medicineId: row.medicineId,
      requestedQuantity: Math.max(1, row.suggestedReorderQuantity ?? row.minimumStock - row.totalAvailable + 1),
    }));
  }

  const snapshotItems = await buildItemsSnapshot(shopId, inputItems);
  const validatedAgents = await validateAssignedAgents(shop, agentIds);

  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const fy = financialYear();
      const counter = await Counter.findOneAndUpdate(
        { _id: `pr:${shop._id}:${fy}` },
        { $inc: { seq: 1 } },
        { upsert: true, new: true, session, setDefaultsOnInsert: true }
      );
      const requestNumber = `PR-${fy}-${String(counter.seq).padStart(6, '0')}`;
      [created] = await PurchaseRequest.create(
        [
          {
            shopId: shop._id,
            requestNumber,
            status: 'draft',
            items: snapshotItems,
            agentIds: validatedAgents,
            createdBy: user._id,
          },
        ],
        { session }
      );
    });
    return created;
  } finally {
    await session.endSession();
  }
};

export const listByShop = async (user, shopId, { status, page = 1, limit = 20 } = {}) => {
  const shop = await getAccessibleShopOr404(user, shopId);
  const q = { shopId: shop._id };
  if (status) q.status = status;

  const currentPage = Math.max(Number(page) || 1, 1);
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [items, total] = await Promise.all([
    PurchaseRequest.find(q)
      .sort({ createdAt: -1 })
      .skip((currentPage - 1) * cappedLimit)
      .limit(cappedLimit),
    PurchaseRequest.countDocuments(q),
  ]);
  return {
    items,
    pagination: { page: currentPage, limit: cappedLimit, total, pages: Math.ceil(total / cappedLimit) },
  };
};

export const listForAgent = async (user, { status, page = 1, limit = 20 } = {}) => {
  const shops = await Shop.find({ isActive: true, assignedAgents: user._id }).select('_id');
  const activeShopIds = shops.map((s) => s._id);
  const allowedStatuses = status ? [status] : ['approved', 'quoted', 'accepted'];
  const q = {
    shopId: { $in: activeShopIds },
    agentIds: user._id,
    status: { $in: allowedStatuses },
  };

  const currentPage = Math.max(Number(page) || 1, 1);
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [items, total] = await Promise.all([
    PurchaseRequest.find(q)
      .populate('shopId', 'shopName address.city')
      .sort({ approvedAt: -1, createdAt: -1 })
      .skip((currentPage - 1) * cappedLimit)
      .limit(cappedLimit),
    PurchaseRequest.countDocuments(q),
  ]);

  return {
    items: items.map((doc) => filterRequestForRole(doc, user)),
    pagination: { page: currentPage, limit: cappedLimit, total, pages: Math.ceil(total / cappedLimit) },
  };
};

export const getRequestById = async (user, id) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new ApiError(404, 'Purchase request not found');
  const shop = await Shop.findById(pr.shopId);
  if (!shop) throw new ApiError(404, 'Purchase request not found');

  if (user.role === ROLES.AGENT) {
    const isApproved = ['approved', 'quoted', 'accepted'].includes(pr.status);
    const isSelected = pr.agentIds.some((aid) => String(aid) === String(user._id));
    const isAssigned = shop.isActive && shop.assignedAgents.some((aid) => String(aid) === String(user._id));
    if (!isApproved || !isSelected || !isAssigned) {
      throw new ApiError(404, 'Purchase request not found');
    }
    return filterRequestForRole(pr, user);
  }

  if (!canAccessShop(user, shop)) throw new ApiError(404, 'Purchase request not found');
  return pr;
};

export const updateDraft = async (user, id, payload) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new ApiError(404, 'Purchase request not found');
  const shop = await getAccessibleShopOr404(user, pr.shopId);
  if (pr.status !== 'draft') throw new ApiError(409, 'Only draft purchase requests can be edited');

  const updates = {};
  if (payload.items !== undefined) updates.items = await buildItemsSnapshot(shop._id, payload.items);
  if (payload.agentIds !== undefined) updates.agentIds = await validateAssignedAgents(shop, payload.agentIds);

  const updated = await PurchaseRequest.findOneAndUpdate(
    { _id: pr._id, status: 'draft' },
    { $set: updates },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'Only draft purchase requests can be edited');
  return updated;
};

export const approvePurchaseRequest = async (user, id, { agentIds } = {}) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new ApiError(404, 'Purchase request not found');
  const shop = await getAccessibleShopOr404(user, pr.shopId);
  if (!shop.isActive) throw new ApiError(409, 'Shop is inactive');
  if (pr.status !== 'draft') throw new ApiError(409, 'Only draft purchase requests can be approved');

  const candidateAgents = agentIds !== undefined ? agentIds : pr.agentIds;
  const validatedAgents = await validateAssignedAgents(shop, candidateAgents);
  if (!validatedAgents.length) {
    throw new ApiError(400, 'At least one active assigned agent is required for approval');
  }

  const updated = await PurchaseRequest.findOneAndUpdate(
    { _id: pr._id, status: 'draft' },
    {
      $set: {
        status: 'approved',
        agentIds: validatedAgents,
        approvedBy: user._id,
        approvedAt: new Date(),
      },
    },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'Only draft purchase requests can be approved');

  await logAudit({
    actorId: user._id,
    actorRole: user.role,
    action: 'PURCHASE_REQUEST_APPROVED',
    entityType: 'PurchaseRequest',
    entityId: updated._id,
    shopId: updated.shopId,
    before: { status: 'draft' },
    after: { status: 'approved', agentIds: updated.agentIds.map(String) },
  }).catch(() => {});

  try {
    await notifyUsers(updated.agentIds, {
      shopId: updated.shopId,
      type: 'PURCHASE_REQUEST_APPROVED',
      severity: 'info',
      title: 'New purchase request',
      message: `Purchase request ${updated.requestNumber} from ${shop.shopName} is open for quotation.`,
      data: { purchaseRequestId: String(updated._id), requestNumber: updated.requestNumber },
    });
  } catch (error) {
    console.error('Post-approve PR notification error:', error.message);
  }

  return updated;
};

export const cancelPurchaseRequest = async (user, id, { cancelReason }) => {
  const pr = await PurchaseRequest.findById(id);
  if (!pr) throw new ApiError(404, 'Purchase request not found');
  await getAccessibleShopOr404(user, pr.shopId);

  const updated = await PurchaseRequest.findOneAndUpdate(
    { _id: pr._id, status: { $in: ['draft', 'approved', 'quoted'] } },
    { $set: { status: 'cancelled', cancelReason } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, 'Accepted or already cancelled requests cannot be cancelled');

  await logAudit({
    actorId: user._id,
    actorRole: user.role,
    action: 'PURCHASE_REQUEST_CANCELLED',
    entityType: 'PurchaseRequest',
    entityId: updated._id,
    shopId: updated.shopId,
    before: { status: pr.status },
    after: { status: updated.status, cancelReason: updated.cancelReason },
  }).catch(() => {});

  if (updated.approvedAt && updated.agentIds?.length) {
    try {
      await notifyUsers(updated.agentIds, {
        shopId: updated.shopId,
        type: 'PURCHASE_REQUEST_CANCELLED',
        severity: 'warning',
        title: 'Purchase request cancelled',
        message: `Purchase request ${updated.requestNumber} was cancelled: ${cancelReason}`,
        data: { purchaseRequestId: String(updated._id), requestNumber: updated.requestNumber },
      });
    } catch (error) {
      console.error('Post-cancel PR notification error:', error.message);
    }
  }

  return updated;
};
