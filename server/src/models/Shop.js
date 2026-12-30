import mongoose from 'mongoose';
import User from './User.js';
import { ROLES } from '../utils/constants.js';

const shopSchema = new mongoose.Schema({
  shopName: { type: String, required: true, trim: true },
  registrationNumber: { type: String, trim: true, unique: true, sparse: true },
  address: { line1: { type: String, trim: true }, line2: { type: String, trim: true }, city: { type: String, trim: true }, state: { type: String, trim: true }, pincode: { type: String, trim: true } },
  phone: { type: String, trim: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  assignedAgents: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] },
  settings: {
    verificationIntervalHours: { type: Number, default: 3 },
    timezone: { type: String, default: 'Asia/Kolkata' },
    operatingHours: {
      start: { type: String, default: '09:00' },
      end: { type: String, default: '21:00' },
    },
  },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

shopSchema.pre('validate', async function () {
  const start = this.settings?.operatingHours?.start;
  const end = this.settings?.operatingHours?.end;
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (start !== undefined && !hhmm.test(start)) this.invalidate('settings.operatingHours.start', 'Operating hours start must be HH:MM');
  if (end !== undefined && !hhmm.test(end)) this.invalidate('settings.operatingHours.end', 'Operating hours end must be HH:MM');
  if (start && end && hhmm.test(start) && hhmm.test(end) && start >= end) {
    this.invalidate('settings.operatingHours', 'Operating hours start must be before end');
  }
  if (!this.isModified('ownerId')) return;
  const owner = await User.findOne({ _id: this.ownerId, role: ROLES.OWNER, isActive: true });
  if (!owner) this.invalidate('ownerId', 'ownerId must reference an active owner');
});

export default mongoose.model('Shop', shopSchema);
