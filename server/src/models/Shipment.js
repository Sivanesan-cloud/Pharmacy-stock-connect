import mongoose from 'mongoose';

const shipmentLineSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const shipmentSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseOrder', required: true, index: true },
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },
    distributorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lines: { type: [shipmentLineSchema], required: true },
    dispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    dispatchedAt: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ['dispatched', 'receipt_pending', 'received'],
      default: 'dispatched',
    },
  },
  { timestamps: true }
);

shipmentSchema.index({ orderId: 1, createdAt: -1 });

export default mongoose.model('Shipment', shipmentSchema);
