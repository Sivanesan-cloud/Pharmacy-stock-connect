import Shop from '../models/Shop.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { ROLES } from '../utils/constants.js';
import { canAccessShop } from './shopAccessService.js';
import { disconnectUser } from '../sockets/socketService.js';
import { logAudit } from './auditService.js';

const cleanUser = (user) => user.toJSON ? user.toJSON() : user;
const pageResult = async (query, page = 1, limit = 20) => {
  const [items, total] = await Promise.all([query.skip((page - 1) * limit).limit(limit), query.model.countDocuments(query.getFilter())]);
  return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};
export const createShop = async (payload) => (await Shop.create(payload)).populate('ownerId', 'name email phone');
export const listShops = async (user, filters) => {
  if (user.role === ROLES.DISTRIBUTOR) throw new ApiError(403, 'You are not authorized to list shops');
  const query = {};
  if (user.role === ROLES.OWNER) query.ownerId = user._id;
  if (user.role === ROLES.EMPLOYEE) query._id = { $in: user.shopIds };
  if (user.role === ROLES.AGENT) query.assignedAgents = user._id;
  if (filters.isActive !== undefined) query.isActive = filters.isActive;
  if (filters.search) query.$or = [{ shopName: { $regex: filters.search, $options: 'i' } }, { 'address.city': { $regex: filters.search, $options: 'i' } }];
  return pageResult(Shop.find(query).populate('ownerId', 'name email phone').sort({ createdAt: -1 }), filters.page || 1, filters.limit || 20);
};
export const updateShop = async (shop, user, payload, ip = null) => {
  const allowed = user.role === ROLES.SUPER_ADMIN ? ['shopName', 'registrationNumber', 'address', 'phone', 'settings', 'ownerId', 'isActive'] : ['shopName', 'address', 'phone', 'settings'];
  const beforeSettings = shop.settings?.toObject ? shop.settings.toObject() : { ...(shop.settings || {}) };
  for (const key of allowed) {
    if (payload[key] === undefined) continue;
    if (key === 'settings' && payload.settings && typeof payload.settings === 'object') {
      const current = shop.settings?.toObject ? shop.settings.toObject() : { ...(shop.settings || {}) };
      const nextSettings = { ...current, ...payload.settings };
      if (payload.settings.operatingHours) {
        nextSettings.operatingHours = { ...(current.operatingHours || {}), ...payload.settings.operatingHours };
      }
      shop.settings = nextSettings;
    } else {
      shop[key] = payload[key];
    }
  }
  await shop.save();
  if (payload.settings !== undefined) {
    await logAudit({ actorId: user._id, actorRole: user.role, action: 'SHOP_SETTINGS_UPDATED', entityType: 'Shop', entityId: shop._id, shopId: shop._id, before: beforeSettings, after: shop.settings?.toObject ? shop.settings.toObject() : shop.settings, ip }).catch(() => {});
  }
  return shop.populate('ownerId', 'name email phone');
};
export const setShopStatus = async (shop, isActive) => { shop.isActive = isActive; await shop.save(); return shop; };
export const createEmployee = async (shop, payload, actor = null, ip = null) => {
  if (await User.exists({ email: payload.email })) throw new ApiError(409, 'A user with this email already exists');
  const employee = await User.create({ ...payload, role: ROLES.EMPLOYEE, shopIds: [shop._id] });
  await logAudit({ actorId: actor?._id || null, actorRole: actor?.role || 'system', action: 'USER_CREATED', entityType: 'User', entityId: employee._id, shopId: shop._id, after: { name: employee.name, email: employee.email, role: employee.role, isActive: employee.isActive }, ip }).catch(() => {});
  return cleanUser(employee);
};
const employeeFilter = (shop, userId) => ({ _id: userId, role: ROLES.EMPLOYEE, shopIds: shop._id });
export const listEmployees = async (shop) => User.find({ role: ROLES.EMPLOYEE, shopIds: shop._id }).select('name email phone isActive shopIds createdAt');
export const updateEmployee = async (shop, userId, payload, actor = null, ip = null) => {
  const employee = await User.findOne(employeeFilter(shop, userId));
  if (!employee) throw new ApiError(404, 'Employee not found in this shop');
  const wasActive = employee.isActive;
  for (const key of ['name', 'phone', 'isActive']) if (payload[key] !== undefined) employee[key] = payload[key];
  await employee.save();
  if (wasActive !== employee.isActive) {
    await logAudit({ actorId: actor?._id || null, actorRole: actor?.role || 'system', action: 'USER_STATUS_CHANGED', entityType: 'User', entityId: employee._id, shopId: shop._id, before: { isActive: wasActive }, after: { isActive: employee.isActive }, ip }).catch(() => {});
  }
  if (wasActive && employee.isActive === false) disconnectUser(String(employee._id));
  return cleanUser(employee);
};
export const assignAgent = async (shop, agentId) => {
  const agent = await User.findOne({ _id: agentId, role: ROLES.AGENT, isActive: true });
  if (!agent) throw new ApiError(400, 'Agent must be an active user with role agent');
  await Shop.updateOne({ _id: shop._id }, { $addToSet: { assignedAgents: agentId } });
  return Shop.findById(shop._id).populate('assignedAgents', 'name email phone');
};
export const removeAgent = async (shop, agentId) => {
  await Shop.updateOne({ _id: shop._id }, { $pull: { assignedAgents: agentId } });
  disconnectUser(String(agentId));
};
export const listAgents = async (shop) => (await Shop.findById(shop._id).populate('assignedAgents', 'name email phone')).assignedAgents;
export const listSelectableUsers = async ({ role, page = 1, limit = 20 }) => pageResult(User.find({ role }).select('name email phone role isActive distributorId').sort({ name: 1 }), page, limit);
export const linkAgentDistributor = async (agentId, distributorId) => {
  const [agent, distributor] = await Promise.all([
    User.findOne({ _id: agentId, role: ROLES.AGENT, isActive: true }),
    User.findOne({ _id: distributorId, role: ROLES.DISTRIBUTOR, isActive: true }),
  ]);
  if (!agent) throw new ApiError(404, 'Active agent not found');
  if (!distributor) throw new ApiError(400, 'Distributor must be an active user with role distributor');
  agent.distributorId = distributor._id;
  await agent.save();
  return cleanUser(agent);
};
export const mayManageShop = (user, shop) => user.role === ROLES.SUPER_ADMIN || (user.role === ROLES.OWNER && canAccessShop(user, shop));
