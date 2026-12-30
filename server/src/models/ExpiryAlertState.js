import mongoose from 'mongoose';

export const EXPIRY_WINDOWS = Object.freeze(['none', 'd90', 'd60', 'd30', 'expired']);

const expiryAlertStateSchema = new mongoose.Schema(
  {
    inventoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Inventory', required: true, unique: true },
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },
    lastWindowAlerted: { type: String, enum: EXPIRY_WINDOWS, default: 'none' },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export default mongoose.model('ExpiryAlertState', expiryAlertStateSchema);
