import mongoose from 'mongoose';
const schema = new mongoose.Schema({ shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true }, medicineId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true }, minimumStock: { type: Number, required: true, min: 0 }, targetStock: { type: Number, min: 0 }, lowStockAlertActive: { type: Boolean, default: false } }, { timestamps: true });
schema.pre('validate', function () { if (this.targetStock !== undefined && this.targetStock < this.minimumStock) this.invalidate('targetStock', 'Target stock must be at least minimum stock'); }); schema.index({ shopId: 1, medicineId: 1 }, { unique: true });
export default mongoose.model('ShopMedicineSettings', schema);
