import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze([
  'LOW_STOCK',
  'LOW_STOCK_RESOLVED',
  'EXPIRY_SOON',
  'EXPIRED',
  'VERIFICATION_DUE',
  'VERIFICATION_PENDING_APPROVAL',
  'VERIFICATION_APPROVED',
  'VERIFICATION_REJECTED',
  'PURCHASE_REQUEST_APPROVED',
  'QUOTATION_SUBMITTED',
  'QUOTATION_ACCEPTED',
  'QUOTATION_REJECTED',
  'PURCHASE_REQUEST_CANCELLED',
  'ORDER_PLACED',
  'SHIPMENT_DISPATCHED',
  'RECEIPT_PENDING_CONFIRMATION',
  'RECEIPT_CONFIRMED',
  'RECEIPT_REJECTED',
  'ORDER_CANCELLED',
  'ORDER_CLOSED',
]);

export const NOTIFICATION_SEVERITIES = Object.freeze(['info', 'warning', 'critical']);

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },
  type: { type: String, enum: NOTIFICATION_TYPES, required: true },
  severity: { type: String, enum: NOTIFICATION_SEVERITIES, required: true },
  title: { type: String, required: true, trim: true },
  message: { type: String, required: true, trim: true },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  dedupeKey: { type: String },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index(
  { userId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export default mongoose.model('Notification', notificationSchema);
