import mongoose from 'mongoose';
import AuditLog from '../models/AuditLog.js';
import Shop from '../models/Shop.js';
import ApiError from '../utils/ApiError.js';
import { ROLES } from '../utils/constants.js';

const FORBIDDEN_KEY_PATTERN = /password|token|secret|hash/i;

const sanitizeValue = (value) => {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value instanceof Date || value instanceof mongoose.Types.ObjectId) return value;
  if (typeof value === 'object') {
    const plain = value.toObject ? value.toObject() : value;
    const out = {};
    for (const [k, v] of Object.entries(plain)) {
      if (FORBIDDEN_KEY_PATTERN.test(k)) continue;
      out[k] = sanitizeValue(v);
    }
    return out;
  }
  return value;
};

export const logAudit = async (
  { actorId = null, actorRole = 'anonymous', action, entityType, entityId = null, shopId = null, before = null, after = null, ip = null, userAgent = null },
  session = null
) => {
  const doc = {
    actorId,
    actorRole,
    action,
    entityType,
    entityId,
    shopId,
    before: sanitizeValue(before),
    after: sanitizeValue(after),
    ip,
    userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 512) : null,
  };
  if (session) {
    const [created] = await AuditLog.create([doc], { session });
    return created;
  }
  return AuditLog.create(doc);
};

export const listAuditLogs = async (user, { shopId, action, entityType, from, to, page = 1, limit = 20 } = {}) => {
  if (![ROLES.SUPER_ADMIN, ROLES.OWNER].includes(user.role)) {
    throw new ApiError(403, 'You are not authorized to view audit logs');
  }

  const q = {};
  if (user.role === ROLES.OWNER) {
    const ownedShops = await Shop.find({ ownerId: user._id }).select('_id');
    const ownedIds = ownedShops.map((s) => s._id);
    if (shopId) {
      if (!ownedIds.some((id) => String(id) === String(shopId))) {
        throw new ApiError(403, 'You are not authorized to view audit logs for this shop');
      }
      q.shopId = shopId;
    } else {
      q.shopId = { $in: ownedIds };
    }
  } else if (shopId) {
    q.shopId = shopId;
  }

  if (action) q.action = action;
  if (entityType) q.entityType = entityType;
  if (from || to) {
    q.createdAt = {
      ...(from && { $gte: new Date(from) }),
      ...(to && { $lte: new Date(to) }),
    };
  }

  const currentPage = Math.max(Number(page) || 1, 1);
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [items, total] = await Promise.all([
    AuditLog.find(q)
      .populate('actorId', 'name email role')
      .sort({ createdAt: -1 })
      .skip((currentPage - 1) * cappedLimit)
      .limit(cappedLimit),
    AuditLog.countDocuments(q),
  ]);

  return {
    items,
    pagination: { page: currentPage, limit: cappedLimit, total, pages: Math.ceil(total / cappedLimit) },
  };
};
