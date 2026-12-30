import mongoose from 'mongoose';

const receiptLineSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
    batchNumber: { type: String, required: true, trim: true, uppercase: true },
    expiryDate: { type: Date, required: true },
    receivedQuantity: { type: Number, required: true, min: 0 },
    acceptedQuantity: { type: Number, required: true, min: 0 },
    rejectedQuantity: { type: Number, required: true, min: 0 },
    shortQuantity: { type: Number, required: true, min: 0 },
    mrpPaise: { type: Number, required: true, min: 0 },
    sellingPricePaise: { type: Number, required: true, min: 0 },
    discrepancyReason: { type: String, trim: true, maxlength: 300 },
  },
  { _id: false }
);

receiptLineSchema.pre('validate', function () {
  if (this.sellingPricePaise > this.mrpPaise) {
    this.invalidate('sellingPricePaise', 'Selling price cannot exceed MRP');
  }
});

const goodsReceiptSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseOrder', required: true, index: true },
    shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shipment', required: true },
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },
    idempotencyKey: { type: String, required: true },
    lines: { type: [receiptLineSchema], required: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'rejected'],
      default: 'pending',
    },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decisionNote: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

goodsReceiptSchema.index({ shopId: 1, idempotencyKey: 1 }, { unique: true });
goodsReceiptSchema.index(
  { shipmentId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['pending', 'confirmed'] } } }
);

export default mongoose.model('GoodsReceipt', goodsReceiptSchema);
