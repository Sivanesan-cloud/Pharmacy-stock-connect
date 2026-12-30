import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import Shop from '../models/Shop.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { ROLES } from '../utils/constants.js';
import { emitToUser } from '../sockets/socketService.js';

export const recipientsForShop = async (shopId, { ownerOnly = false } = {}) => {
  const shop = await Shop.findById(shopId).select('ownerId');
  if (!shop) return [];
  if (ownerOnly) {
    const owner = await User.findOne({ _id: shop.ownerId, isActive: true }).select('_id');
    return owner ? [owner._id] : [];
  }
  const users = await User.find({
    isActive: true,
    $or: [
      { _id: shop.ownerId },
      { role: ROLES.EMPLOYEE, shopIds: shop._id },
    ],
  }).select('_id');
  return users.map((u) => u._id);
};

const emitNotificationsAndCounts = async (inserted) => {
  for (const notification of inserted) {
    try {
      const uid = String(notification.userId);
      emitToUser(uid, 'notification:new', notification.toJSON ? notification.toJSON() : notification);
      const count = await Notification.countDocuments({ userId: notification.userId, readAt: null });
      emitToUser(uid, 'notification:count', { unreadCount: count });
    } catch (error) {
      console.error('Socket notification emit failed:', error.message);
    }
  }
};

export const notifyUsers = async (userIds, payload, { dedupeKey } = {}) => {
  const uniqueIds = [...new Set((userIds || []).map((id) => String(id)))];
  if (!uniqueIds.length) return [];

  const docs = uniqueIds.map((userId) => ({
    userId,
    shopId: payload.shopId,
    type: payload.type,
    severity: payload.severity,
    title: payload.title,
    message: payload.message,
    data: payload.data || {},
    ...(dedupeKey ? { dedupeKey } : {}),
  }));

  let inserted = [];
  try {
    inserted = await Notification.insertMany(docs, { ordered: false });
  } catch (error) {
    const writeErrors = error?.writeErrors || [];
    const nonDuplicate = writeErrors.some((we) => we?.code !== 11000 && we?.err?.code !== 11000);
    if (error?.code !== 11000 && (!writeErrors.length || nonDuplicate)) {
      throw error;
    }
    inserted = error?.insertedDocs || [];
  }

  if (inserted.length) {
    await emitNotificationsAndCounts(inserted);
  }
  return inserted;
};

export const notifyShop = async (shopId, payload, { ownerOnly = false, dedupeKey } = {}) => {
  const userIds = await recipientsForShop(shopId, { ownerOnly });
  return notifyUsers(userIds, { ...payload, shopId }, { dedupeKey });
};

export const list = async (user, { unreadOnly, type, page = 1, limit = 20 } = {}) => {
  const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const currentPage = Math.max(Number(page) || 1, 1);
  const query = { userId: user._id };
  if (unreadOnly === true || unreadOnly === 'true') query.readAt = null;
  if (type) query.type = type;

  const [items, total] = await Promise.all([
    Notification.find(query)
      .sort({ createdAt: -1 })
      .skip((currentPage - 1) * cappedLimit)
      .limit(cappedLimit),
    Notification.countDocuments(query),
  ]);

  return {
    items,
    pagination: {
      page: currentPage,
      limit: cappedLimit,
      total,
      pages: Math.ceil(total / cappedLimit),
    },
  };
};

export const unreadCount = async (user) => Notification.countDocuments({ userId: user._id, readAt: null });

export const markRead = async (user, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) throw new ApiError(400, 'Invalid notification id');
  const existing = await Notification.findOne({ _id: id, userId: user._id });
  if (!existing) throw new ApiError(404, 'Notification not found');
  if (!existing.readAt) {
    existing.readAt = new Date();
    await existing.save();
    try {
      const count = await unreadCount(user);
      emitToUser(String(user._id), 'notification:count', { unreadCount: count });
    } catch (error) {
      console.error('Socket count emit failed:', error.message);
    }
  }
  return existing;
};

export const markAllRead = async (user, { shopId } = {}) => {
  const query = { userId: user._id, readAt: null };
  if (shopId) {
    if (!mongoose.isObjectIdOrHexString(shopId)) throw new ApiError(400, 'Invalid shop id');
    query.shopId = shopId;
  }
  const result = await Notification.updateMany(query, { $set: { readAt: new Date() } });
  try {
    const count = await unreadCount(user);
    emitToUser(String(user._id), 'notification:count', { unreadCount: count });
  } catch (error) {
    console.error('Socket count emit failed:', error.message);
  }
  return { modifiedCount: result.modifiedCount };
};
