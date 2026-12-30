import mongoose from 'mongoose';

const jobLockSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  lockedAt: { type: Date, default: Date.now },
});

jobLockSchema.index({ lockedAt: 1 }, { expireAfterSeconds: 3600 });

jobLockSchema.statics.acquireLock = async function acquireLock(name, tickId) {
  try {
    await this.create({ _id: `${name}:${tickId}`, lockedAt: new Date() });
    return true;
  } catch (error) {
    if (error?.code === 11000) return false;
    throw error;
  }
};

export default mongoose.model('JobLock', jobLockSchema);
