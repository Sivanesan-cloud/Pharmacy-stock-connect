import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
    medicineName: { type: String, required: true, trim: true },
    brandName: { type: String, trim: true, default: '' },
    strength: { type: String, trim: true, default: '' },
    dosageForm: { type: String, trim: true, default: '' },
    orderedQuantity: { type: Number, required: true, min: 1 },
    unitPricePaise: { type: Number, required: true, min: 0 },
    gstRatePercent: { type: Number, required: true, min: 0 },
    dispatchedQuantity: { type: Number, default: 0, min: 0 },
    acceptedQuantity: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const purchaseOrderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },
    requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseRequest', required: true },
    quotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', required: true, unique: true },
    distributorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expectedDeliveryDate: { type: Date, default: null },
    items: { type: [orderItemSchema], required: true },
    status: {
      type: String,
      enum: ['placed', 'dispatched', 'partially_received', 'received', 'closed', 'cancelled'],
      default: 'placed',
    },
    cancelReason: { type: String, trim: true, maxlength: 300 },
    closeReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

purchaseOrderSchema.index({ shopId: 1, createdAt: -1 });
purchaseOrderSchema.index({ distributorId: 1, createdAt: -1 });

export default mongoose.model('PurchaseOrder', purchaseOrderSchema);
