import mongoose from 'mongoose';
import Shop from '../models/Shop.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { canAccessShop } from '../services/shopAccessService.js';
import { ROLES } from '../utils/constants.js';

export const requireShopAccess = (paramName = 'id') => asyncHandler(async (req, _res, next) => {
  const id = req.params[paramName];
  if (!mongoose.isObjectIdOrHexString(id)) throw new ApiError(400, 'Invalid shop id');
  const shop = await Shop.findById(id);
  if (!shop) throw new ApiError(404, 'Shop not found');
  const privilegedInactiveReader = req.user.role === ROLES.SUPER_ADMIN || (req.user.role === ROLES.OWNER && String(shop.ownerId) === String(req.user._id));
  if ((!shop.isActive && !privilegedInactiveReader) || !canAccessShop(req.user, shop)) throw new ApiError(403, 'You are not authorized to access this shop');
  req.shop = shop;
  next();
});
