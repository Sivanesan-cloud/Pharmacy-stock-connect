import { query } from 'express-validator';

const oid = (v) => /^[a-f\d]{24}$/i.test(v);

export const reportQueryValidation = [
  query('shopId').optional().custom(oid).withMessage('Invalid shop id'),
  query('from').optional().isISO8601().withMessage('Invalid from date'),
  query('to').optional().isISO8601().withMessage('Invalid to date'),
  query('groupBy').optional().isIn(['day', 'week', 'month']).withMessage('groupBy must be day, week, or month'),
  query('format').optional().isIn(['json', 'csv']).withMessage('format must be json or csv'),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];
