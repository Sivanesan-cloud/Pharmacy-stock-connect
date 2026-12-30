import mongoose from 'mongoose';

const quotationItemSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
    unitPricePaise: { type: Number, required: true, min: 0 },
    gstRatePercent: { type: Number, required: true, min: 0 },
    availableQuantity: { type: Number, required: true, min: 0 },
    taxablePaise: { type: Number, required: true, min: 0 },
    gstPaise: { type: Number, required: true, min: 0 },
    lineTotalPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const quotationSchema = new mongoose.Schema(
  {
    requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseRequest', required: true, index: true },
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    distributorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    items: { type: [quotationItemSchema], required: true },
    totals: {
      taxablePaise: { type: Number, required: true, min: 0 },
      gstPaise: { type: Number, required: true, min: 0 },
      grandTotalPaise: { type: Number, required: true, min: 0 },
      availableLines: { type: Number, required: true, min: 0 },
    },
    deliveryDate: { type: Date, required: true },
    validUntil: { type: Date, required: true },
    status: {
      type: String,
      enum: ['submitted', 'accepted', 'rejected', 'superseded', 'expired'],
      default: 'submitted',
    },
  },
  { timestamps: true }
);

quotationSchema.index({ requestId: 1, agentId: 1, createdAt: -1 });
quotationSchema.index({ requestId: 1, status: 1 });

export default mongoose.model('Quotation', quotationSchema);
