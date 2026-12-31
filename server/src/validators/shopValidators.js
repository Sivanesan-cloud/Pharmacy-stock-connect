import { body, param, query } from 'express-validator';
import { ROLES } from '../utils/constants.js';
const objectId = (value) => /^[a-f\d]{24}$/i.test(value);
const phone = /^((\+91)?[6-9]\d{9})$/;
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const fields = [
  body('shopName').optional().isString().trim().notEmpty(), body('registrationNumber').optional().isString().trim(),
  body('address').optional().isObject(), body('address.line1').optional().isString().trim(), body('address.line2').optional().isString().trim(), body('address.city').optional().isString().trim(), body('address.state').optional().isString().trim(), body('address.pincode').optional().matches(/^\d{6}$/),
  body('phone').optional().matches(phone).withMessage('Phone must be a valid Indian mobile number'),
  body('settings').optional().isObject(), body('settings.verificationIntervalHours').optional().isNumeric(), body('settings.timezone').optional().isString().trim(),
  body('settings.operatingHours').optional().isObject(),
  body('settings.operatingHours.start').optional().matches(hhmm).withMessage('Operating hours start must be HH:MM'),
  body('settings.operatingHours.end').optional().matches(hhmm).withMessage('Operating hours end must be HH:MM'),
  body('settings.operatingHours').optional().custom((val, { req }) => {
    const start = val?.start ?? req.shop?.settings?.operatingHours?.start ?? '09:00';
    const end = val?.end ?? req.shop?.settings?.operatingHours?.end ?? '21:00';
    if (hhmm.test(start) && hhmm.test(end) && start >= end) {
      throw new Error('Operating hours start must be before end');
    }
    return true;
  }),
];
export const shopIdValidation = [param('id').custom(objectId).withMessage('Invalid shop id')];
const rejectUnknownShopFields = (allowed) => body().custom((value) => {
  const unknown = Object.keys(value || {}).filter((key) => !allowed.includes(key));
  if (unknown.length) throw new Error(`Unknown fields: ${unknown.join(', ')}`);
  return true;
});
const shopFields = ['shopName', 'registrationNumber', 'address', 'phone', 'settings', 'ownerId', 'isActive'];
export const createShopValidation = [rejectUnknownShopFields(shopFields.filter((key) => key !== 'isActive')), body('shopName').isString().trim().notEmpty(), body('ownerId').custom(objectId).withMessage('Invalid owner id'), ...fields];
export const updateShopValidation = [shopIdValidation, rejectUnknownShopFields(shopFields), ...fields, body('ownerId').optional().custom(objectId), body('isActive').optional().isBoolean().toBoolean()];
export const statusValidation = [shopIdValidation, body('isActive').isBoolean().toBoolean()];
export const listShopValidation = [query('isActive').optional().isBoolean().toBoolean(), query('search').optional().trim(), query('page').optional().isInt({ min: 1 }).toInt(), query('limit').optional().isInt({ min: 1, max: 100 }).toInt()];
export const employeeValidation = [shopIdValidation, body('name').isString().trim().notEmpty(), body('email').isEmail().normalizeEmail(), body('phone').optional().matches(phone), body('password').isLength({ min: 8 })];
export const employeeUpdateValidation = [shopIdValidation, param('userId').custom(objectId).withMessage('Invalid user id'), body('name').optional().isString().trim().notEmpty(), body('phone').optional().matches(phone), body('isActive').optional().isBoolean().toBoolean()];
export const agentValidation = [shopIdValidation, body('agentId').custom(objectId).withMessage('Invalid agent id')];
export const agentParamValidation = [shopIdValidation, param('agentId').custom(objectId).withMessage('Invalid agent id')];
export const usersValidation = [query('role').isIn([ROLES.OWNER, ROLES.AGENT, ROLES.DISTRIBUTOR]), query('search').optional().isString().trim().isLength({ max: 100 }), query('isActive').optional().isBoolean().toBoolean(), query('page').optional().isInt({ min: 1 }).toInt(), query('limit').optional().isInt({ min: 1, max: 100 }).toInt()];
export const linkDistributorValidation = [param('id').custom(objectId).withMessage('Invalid user id'), body('distributorId').custom(objectId).withMessage('Invalid distributor id')];
