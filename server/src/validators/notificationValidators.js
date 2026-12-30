import { body, param, query } from 'express-validator';
import { NOTIFICATION_TYPES } from '../models/Notification.js';

const objectId = (value) => /^[a-f\d]{24}$/i.test(value);

export const listNotificationsValidation = [
  query('unreadOnly').optional().isBoolean().toBoolean(),
  query('type').optional().isIn(NOTIFICATION_TYPES).withMessage('Invalid notification type'),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const markReadValidation = [
  param('id').custom(objectId).withMessage('Invalid notification id'),
];

export const markAllReadValidation = [
  body('shopId').optional().custom(objectId).withMessage('Invalid shop id'),
];
