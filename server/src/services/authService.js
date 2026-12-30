import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { env } from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import { logAudit } from './auditService.js';
const issueToken = (user) => jwt.sign({ id: user._id, role: user.role }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
export const login = async ({ email, password }, ip = null, userAgent = null) => {
  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    await logAudit({ actorId: user?._id || null, actorRole: user?.role || 'anonymous', action: 'LOGIN_FAILED', entityType: 'User', entityId: user?._id || null, after: { email, reason: 'invalid_credentials' }, ip, userAgent }).catch(() => {});
    throw new ApiError(401, 'Invalid email or password');
  }
  if (!user.isActive) {
    await logAudit({ actorId: user._id, actorRole: user.role, action: 'LOGIN_FAILED', entityType: 'User', entityId: user._id, after: { email, reason: 'inactive' }, ip, userAgent }).catch(() => {});
    throw new ApiError(403, 'This account is inactive');
  }
  return { token: issueToken(user), user: user.toJSON() };
};
export const register = async (payload, actor = null, ip = null, userAgent = null) => {
  if (await User.exists({ email: payload.email })) throw new ApiError(409, 'A user with this email already exists');
  const user = await User.create(payload);
  await logAudit({ actorId: actor?._id || null, actorRole: actor?.role || 'system', action: 'USER_CREATED', entityType: 'User', entityId: user._id, after: { name: user.name, email: user.email, role: user.role, isActive: user.isActive }, ip, userAgent }).catch(() => {});
  return user.toJSON();
};
export const changePassword = async (userId, currentPassword, newPassword, actor = null, ip = null, userAgent = null) => {
  const user = await User.findById(userId).select('+password');
  if (!(await user.comparePassword(currentPassword))) throw new ApiError(400, 'Current password is incorrect');
  user.password = newPassword; await user.save();
  await logAudit({ actorId: actor?._id || user._id, actorRole: actor?.role || user.role, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: user._id, ip, userAgent }).catch(() => {});
  return { token: issueToken(user) };
};
