import mongoose from 'mongoose';

const requestItemSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
    medicineName: { type: String, required: true, trim: true },
    brandName: { type: String, trim: true, default: '' },
    strength: { type: String, trim: true, default: '' },
    dosageForm: { type: String, trim: true, default: '' },
    requestedQuantity: { type: Number, required: true, min: 1 },
    suggestedQuantity: { type: Number, default: null },
  },
  { _id: false }
);

const purchaseRequestSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },
    requestNumber: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['draft', 'approved', 'quoted', 'accepted', 'cancelled'],
      default: 'draft',
    },
    items: {
      type: [requestItemSchema],
      validate: {
        validator: (v) => Array.isArray(v) && v.length >= 1 && v.length <= 100,
        message: 'Purchase request must have 1 to 100 items',
      },
    },
    agentIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    acceptedQuotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation' },
    cancelReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

purchaseRequestSchema.index({ shopId: 1, createdAt: -1 });
purchaseRequestSchema.index({ shopId: 1, status: 1 });
purchaseRequestSchema.index({ agentIds: 1, status: 1 });

export default mongoose.model('PurchaseRequest', purchaseRequestSchema);
