import { body, param, query } from 'express-validator';
import ApiError from '../utils/ApiError.js';

const oid = (v) => /^[a-f\d]{24}$/i.test(v);

export const rejectUnknownFields = (allowedFields) => (req, _res, next) => {
  const keys = Object.keys(req.body || {});
  const unknown = keys.filter((k) => !allowedFields.includes(k));
  if (unknown.length) {
    return next(new ApiError(400, `Unknown fields: ${unknown.join(', ')}`));
  }
  return next();
};

export const rejectUnknownItemFields = (allowedItemFields) => (req, _res, next) => {
  const items = req.body?.items;
  if (Array.isArray(items)) {
    for (const item of items) {
      if (item && typeof item === 'object') {
        const unknown = Object.keys(item).filter((k) => !allowedItemFields.includes(k));
        if (unknown.length) {
          return next(new ApiError(400, `Unknown item fields: ${unknown.join(', ')}`));
        }
      }
    }
  }
  return next();
};

const pagination = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const idParam = [param('id').custom(oid).withMessage('Invalid id')];
export const shopIdParam = [param('shopId').custom(oid).withMessage('Invalid shop id')];

export const listByShopValidation = [
  ...shopIdParam,
  query('status').optional().isIn(['draft', 'approved', 'quoted', 'accepted', 'cancelled']),
  ...pagination,
];

export const listAgentValidation = [
  query('status').optional().isIn(['approved', 'quoted', 'accepted']),
  ...pagination,
];

export const listAgentQuotationsValidation = [
  query('status').optional().isIn(['submitted', 'accepted', 'rejected', 'superseded', 'expired']),
  ...pagination,
];

export const createPurchaseRequestValidation = [
  rejectUnknownFields(['shopId', 'fromLowStock', 'items', 'agentIds']),
  rejectUnknownItemFields(['medicineId', 'requestedQuantity']),
  body('shopId').custom(oid).withMessage('Invalid shopId'),
  body('fromLowStock').optional().isBoolean().toBoolean(),
  body('items').optional().isArray({ min: 1, max: 100 }),
  body('items.*.medicineId').custom(oid).withMessage('Invalid medicineId'),
  body('items.*.requestedQuantity').isInt({ min: 1 }).toInt(),
  body('agentIds').optional().isArray({ max: 50 }),
  body('agentIds.*').custom(oid).withMessage('Invalid agentId'),
];

export const updateDraftValidation = [
  ...idParam,
  rejectUnknownFields(['items', 'agentIds']),
  rejectUnknownItemFields(['medicineId', 'requestedQuantity']),
  body('items').optional().isArray({ min: 1, max: 100 }),
  body('items.*.medicineId').custom(oid).withMessage('Invalid medicineId'),
  body('items.*.requestedQuantity').isInt({ min: 1 }).toInt(),
  body('agentIds').optional().isArray({ max: 50 }),
  body('agentIds.*').custom(oid).withMessage('Invalid agentId'),
];

export const approveRequestValidation = [
  ...idParam,
  rejectUnknownFields(['agentIds']),
  body('agentIds').optional().isArray({ min: 1, max: 50 }),
  body('agentIds.*').custom(oid).withMessage('Invalid agentId'),
];

export const cancelRequestValidation = [
  ...idParam,
  rejectUnknownFields(['cancelReason']),
  body('cancelReason').isString().trim().isLength({ min: 3, max: 300 }).withMessage('Cancel reason is required (3-300 chars)'),
];

export const submitQuotationValidation = [
  ...idParam,
  rejectUnknownFields(['items', 'deliveryDate', 'validUntil']),
  rejectUnknownItemFields(['medicineId', 'unitPricePaise', 'availableQuantity']),
  body('items').isArray({ min: 1, max: 100 }),
  body('items.*.medicineId').custom(oid).withMessage('Invalid medicineId'),
  body('items.*.unitPricePaise').isInt({ min: 0 }).toInt(),
  body('items.*.availableQuantity').isInt({ min: 0 }).toInt(),
  body('deliveryDate').isISO8601().withMessage('Valid deliveryDate is required'),
  body('validUntil').isISO8601().withMessage('Valid validUntil date is required'),
];
