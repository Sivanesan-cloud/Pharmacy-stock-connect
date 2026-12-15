import { ROLES } from '../utils/constants.js';
export const canAccessShop = (user, shop) => {
  const id = String(user._id);
  if (user.role === ROLES.SUPER_ADMIN) return true;
  if (user.role === ROLES.OWNER) return String(shop.ownerId) === id;
  if (user.role === ROLES.EMPLOYEE) return user.shopIds.some((shopId) => String(shopId) === String(shop._id));
  if (user.role === ROLES.AGENT) return shop.assignedAgents.some((agentId) => String(agentId) === id);
  return false;
};
