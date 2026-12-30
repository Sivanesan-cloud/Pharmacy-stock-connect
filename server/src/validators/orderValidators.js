import { body, header, param, query } from 'express-validator';
import { rejectUnknownFields, rejectUnknownItemFields } from './purchasingValidators.js';

const oid = (v) => /^[a-f\d]{24}$/i.test(v);

const pagination = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const idParam = [param('id').custom(oid).withMessage('Invalid id')];
export const shopIdParam = [param('shopId').custom(oid).withMessage('Invalid shop id')];

export const listOrdersValidation = [
  query('status').optional().isIn(['placed', 'dispatched', 'partially_received', 'received', 'closed', 'cancelled']),
  ...pagination,
];

export const listShopOrdersValidation = [...shopIdParam, ...listOrdersValidation];

export const dispatchValidation = [
  ...idParam,
  rejectUnknownFields(['lines']),
  body('lines').isArray({ min: 1, max: 100 }),
  body('lines.*').custom((line) => {
    const allowed = ['medicineId', 'quantity'];
    const unknown = Object.keys(line || {}).filter((k) => !allowed.includes(k));
    if (unknown.length) throw new Error(`Unknown line fields: ${unknown.join(', ')}`);
    return true;
  }),
  body('lines.*.medicineId').custom(oid).withMessage('Invalid medicineId'),
  body('lines.*.quantity').isInt({ min: 1 }).toInt(),
];

export const recordReceiptValidation = [
  ...idParam,
  header('idempotency-key').isString().trim().isLength({ min: 8, max: 100 }).withMessage('Idempotency-Key header is required'),
  rejectUnknownFields(['lines']),
  body('lines').isArray({ min: 1, max: 200 }),
  body('lines.*').custom((line) => {
    const allowed = [
      'medicineId',
      'batchNumber',
      'expiryDate',
      'receivedQuantity',
      'acceptedQuantity',
      'rejectedQuantity',
      'shortQuantity',
      'mrpPaise',
      'sellingPricePaise',
      'discrepancyReason',
    ];
    const unknown = Object.keys(line || {}).filter((k) => !allowed.includes(k));
    if (unknown.length) throw new Error(`Unknown line fields: ${unknown.join(', ')}`);
    return true;
  }),
  body('lines.*.medicineId').custom(oid).withMessage('Invalid medicineId'),
  body('lines.*.batchNumber').isString().trim().isLength({ min: 1, max: 50 }),
  body('lines.*.expiryDate').isISO8601(),
  body('lines.*.receivedQuantity').isInt({ min: 0 }).toInt(),
  body('lines.*.acceptedQuantity').isInt({ min: 0 }).toInt(),
  body('lines.*.rejectedQuantity').isInt({ min: 0 }).toInt(),
  body('lines.*.shortQuantity').optional().isInt({ min: 0 }).toInt(),
  body('lines.*.mrpPaise').isInt({ min: 0 }).toInt(),
  body('lines.*.sellingPricePaise').isInt({ min: 0 }).toInt(),
  body('lines.*.discrepancyReason').optional().isString().trim().isLength({ max: 300 }),
];

export const confirmReceiptValidation = [
  ...idParam,
  rejectUnknownFields(['priceOverrides', 'decisionNote']),
  body('priceOverrides').optional().isArray({ max: 200 }),
  body('priceOverrides.*').custom((ov) => {
    const allowed = ['medicineId', 'batchNumber', 'mrpPaise', 'sellingPricePaise'];
    const unknown = Object.keys(ov || {}).filter((k) => !allowed.includes(k));
    if (unknown.length) throw new Error(`Unknown override fields: ${unknown.join(', ')}`);
    return true;
  }),
  body('priceOverrides.*.medicineId').custom(oid),
  body('priceOverrides.*.batchNumber').isString().trim().notEmpty(),
  body('priceOverrides.*.mrpPaise').optional().isInt({ min: 0 }).toInt(),
  body('priceOverrides.*.sellingPricePaise').optional().isInt({ min: 0 }).toInt(),
  body('decisionNote').optional().isString().trim().isLength({ max: 300 }),
];

export const rejectReceiptValidation = [
  ...idParam,
  rejectUnknownFields(['decisionNote']),
  body('decisionNote').isString().trim().isLength({ min: 3, max: 300 }).withMessage('Decision note is required'),
];

export const cancelOrderValidation = [
  ...idParam,
  rejectUnknownFields(['cancelReason']),
  body('cancelReason').isString().trim().isLength({ min: 3, max: 300 }).withMessage('Cancel reason is required'),
];

export const closeOrderValidation = [
  ...idParam,
  rejectUnknownFields(['closeReason']),
  body('closeReason').isString().trim().isLength({ min: 3, max: 300 }).withMessage('Close reason is required'),
];
