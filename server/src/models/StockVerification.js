import mongoose from 'mongoose';

const lineSchema = new mongoose.Schema({
  inventoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Inventory', required: true },
  medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  medicineName: String, brandName: String, strength: String, batchNumber: String, expiryDate: Date,
  purchasePricePaise: { type: Number, required: true }, systemQuantityAtStart: { type: Number, required: true },
  countedQuantity: { type: Number, min: 0, default: null }, systemQuantityAtSubmit: Number, variance: Number,
  varianceValuePaise: Number,
  reason: { type: String, enum: ['none','counting_error','damaged','expired','theft_or_loss','supplier_short','data_entry_error','other'], default: 'none' },
  note: { type: String, trim: true, maxlength: 300 },
  lineStatus: { type: String, enum: ['pending','matched','variance','needs_recount'], default: 'pending' },
}, { _id: false });

const schema = new mongoose.Schema({
  shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true },
  verificationNumber: { type: String, required: true }, status: { type: String, enum: ['draft','submitted','approved','rejected','cancelled'], default: 'draft' },
  scope: { type: String, enum: ['all','selected'], required: true }, startedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  startedAt: { type: Date, default: Date.now }, submittedAt: Date, decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, decidedAt: Date, decisionNote: { type: String, trim: true, maxlength: 300 },
  lines: [lineSchema], totals: { linesCounted: { type: Number, default: 0 }, linesWithVariance: { type: Number, default: 0 }, totalShortage: { type: Number, default: 0 }, totalSurplus: { type: Number, default: 0 }, netVarianceValuePaise: { type: Number, default: 0 } },
}, { timestamps: true });
schema.index({ shopId: 1, createdAt: -1 }); schema.index({ shopId: 1, status: 1 }); schema.index({ shopId: 1, status: 1, decidedAt: -1 });
schema.index({ shopId: 1 }, { unique: true, partialFilterExpression: { status: 'draft' } });
export default mongoose.model('StockVerification', schema);
