import crypto from 'crypto';
import mongoose from 'mongoose';
import Inventory from '../models/Inventory.js';
import Medicine from '../models/Medicine.js';
import Shop from '../models/Shop.js';
import ShopMedicineSettings from '../models/ShopMedicineSettings.js';
import ExpiryAlertState from '../models/ExpiryAlertState.js';
import StockVerification from '../models/StockVerification.js';
import * as notificationService from './notificationService.js';
import {
  startOfTodayKolkata,
  daysToExpiry,
  todayKolkataDateString,
  isWithinOperatingHours,
} from '../utils/dates.js';

const WINDOW_RANK = Object.freeze({
  none: 0,
  d90: 1,
  d60: 2,
  d30: 3,
  expired: 4,
});

const WINDOW_SEVERITY = Object.freeze({
  d90: 'info',
  d60: 'warning',
  d30: 'warning',
  expired: 'critical',
});

const classifyExpiryWindow = (days) => {
  if (days < 0) return 'expired';
  if (days <= 30) return 'd30';
  if (days <= 60) return 'd60';
  if (days <= 90) return 'd90';
  return 'none';
};

export const evaluateLowStock = async (shopId, medicineId) => {
  const settings = await ShopMedicineSettings.findOne({ shopId, medicineId });
  if (!settings || !settings.minimumStock || settings.minimumStock <= 0) return null;

  const [agg] = await Inventory.aggregate([
    {
      $match: {
        shopId: new mongoose.Types.ObjectId(shopId),
        medicineId: new mongoose.Types.ObjectId(medicineId),
        isActive: true,
        expiryDate: { $gte: startOfTodayKolkata() },
      },
    },
    { $group: { _id: null, total: { $sum: '$availableQuantity' } } },
  ]);

  const total = agg?.total || 0;

  if (total <= settings.minimumStock && !settings.lowStockAlertActive) {
    const flipped = await ShopMedicineSettings.findOneAndUpdate(
      { _id: settings._id, lowStockAlertActive: false },
      { $set: { lowStockAlertActive: true } },
      { new: true }
    );
    if (!flipped) return null;

    try {
      const medicine = await Medicine.findById(medicineId).select('medicineName');
      const name = medicine?.medicineName || 'Medicine';
      const reorderQty =
        settings.targetStock !== undefined && settings.targetStock !== null
          ? Math.max(0, settings.targetStock - total)
          : null;
      const reorderPart = reorderQty !== null ? ` Suggested reorder: ${reorderQty}.` : '';

      await notificationService.notifyShop(shopId, {
        type: 'LOW_STOCK',
        severity: total === 0 ? 'critical' : 'warning',
        title: total === 0 ? `Out of stock: ${name}` : `Low stock: ${name}`,
        message: `${name} has ${total} units left (minimum: ${settings.minimumStock}).${reorderPart}`,
        data: {
          medicineId: String(medicineId),
          totalAvailable: total,
          minimumStock: settings.minimumStock,
          suggestedReorderQuantity: reorderQty,
        },
      });
      return 'LOW_STOCK';
    } catch (error) {
      await ShopMedicineSettings.updateOne({ _id: flipped._id }, { $set: { lowStockAlertActive: false } });
      throw error;
    }
  }

  if (total > settings.minimumStock && settings.lowStockAlertActive) {
    const flipped = await ShopMedicineSettings.findOneAndUpdate(
      { _id: settings._id, lowStockAlertActive: true },
      { $set: { lowStockAlertActive: false } },
      { new: true }
    );
    if (!flipped) return null;

    try {
      const medicine = await Medicine.findById(medicineId).select('medicineName');
      const name = medicine?.medicineName || 'Medicine';

      await notificationService.notifyShop(shopId, {
        type: 'LOW_STOCK_RESOLVED',
        severity: 'info',
        title: `Stock replenished: ${name}`,
        message: `${name} is back above minimum (${total} units, minimum: ${settings.minimumStock}).`,
        data: {
          medicineId: String(medicineId),
          totalAvailable: total,
          minimumStock: settings.minimumStock,
        },
      });
      return 'LOW_STOCK_RESOLVED';
    } catch (error) {
      await ShopMedicineSettings.updateOne({ _id: flipped._id }, { $set: { lowStockAlertActive: true } });
      throw error;
    }
  }

  return null;
};

const windowMessage = (window, count) => {
  const label = count === 1 ? '1 batch' : `${count} batches`;
  if (window === 'expired') return `${label} have expired and cannot be sold.`;
  const days = window.slice(1);
  return `${label} expire within ${days} days.`;
};

const windowTitle = (window) => {
  if (window === 'expired') return 'Expired batches detected';
  return `Batches expiring within ${window.slice(1)} days`;
};

export const runExpiryAlerts = async () => {
  const shops = await Shop.find({ isActive: true }).select('_id shopName');
  const todayStr = todayKolkataDateString();
  let shopsProcessed = 0;
  let notificationsCreated = 0;

  for (const shop of shops) {
    try {
      shopsProcessed++;
      const batches = await Inventory.find({
        shopId: shop._id,
        isActive: true,
        availableQuantity: { $gt: 0 },
      }).select('_id medicineId batchNumber expiryDate');

      if (!batches.length) continue;

      const states = await ExpiryAlertState.find({ shopId: shop._id });
      const stateMap = new Map(states.map((s) => [String(s.inventoryId), s.lastWindowAlerted]));

      const grouped = new Map();
      const newlyExpiredMedicineIds = new Set();

      for (const batch of batches) {
        const days = daysToExpiry(batch.expiryDate);
        const newWindow = classifyExpiryWindow(days);
        const prevWindow = stateMap.get(String(batch._id)) || 'none';
        if (WINDOW_RANK[newWindow] > WINDOW_RANK[prevWindow]) {
          if (!grouped.has(newWindow)) grouped.set(newWindow, []);
          grouped.get(newWindow).push(batch);
          if (newWindow === 'expired') {
            newlyExpiredMedicineIds.add(String(batch.medicineId));
          }
        }
      }

      for (const [window, windowBatches] of grouped.entries()) {
        const sortedIds = windowBatches.map((b) => String(b._id)).sort();
        const hash = crypto.createHash('sha256').update(sortedIds.join(',')).digest('hex').slice(0, 12);
        const dedupeKey = `expiry:${shop._id}:${window}:${todayStr}:${hash}`;

        const inserted = await notificationService.notifyShop(
          shop._id,
          {
            type: window === 'expired' ? 'EXPIRED' : 'EXPIRY_SOON',
            severity: WINDOW_SEVERITY[window],
            title: windowTitle(window),
            message: windowMessage(window, windowBatches.length),
            data: {
              window,
              inventoryIds: sortedIds,
              count: windowBatches.length,
            },
          },
          { dedupeKey }
        );
        notificationsCreated += inserted.length;

        // Reliability rule: update ExpiryAlertState only AFTER notifications are saved
        await ExpiryAlertState.bulkWrite(
          windowBatches.map((b) => ({
            updateOne: {
              filter: { inventoryId: b._id },
              update: { $set: { shopId: shop._id, lastWindowAlerted: window } },
              upsert: true,
            },
          }))
        );
      }

      for (const medicineId of newlyExpiredMedicineIds) {
        try {
          await evaluateLowStock(shop._id, medicineId);
        } catch (error) {
          console.error(`Low-stock re-evaluation after expiry failed for shop ${shop._id}:`, error.message);
        }
      }
    } catch (error) {
      console.error(`Expiry alert check failed for shop ${shop._id}:`, error.message);
    }
  }

  return { shopsProcessed, notificationsCreated };
};

export const runVerificationDueAlerts = async (now = new Date()) => {
  const shops = await Shop.find({ isActive: true });
  let shopsProcessed = 0;
  let notificationsCreated = 0;

  for (const shop of shops) {
    try {
      shopsProcessed++;
      if (!isWithinOperatingHours(shop.settings?.operatingHours, now)) continue;

      const [lastSubmitted, lastApproved, draft] = await Promise.all([
        StockVerification.findOne({ shopId: shop._id, status: 'submitted' }).sort({ submittedAt: -1 }),
        StockVerification.findOne({ shopId: shop._id, status: 'approved' }).sort({ decidedAt: -1 }),
        StockVerification.exists({ shopId: shop._id, status: 'draft' }),
      ]);

      if (draft) continue;

      const latest = [lastSubmitted?.submittedAt, lastApproved?.decidedAt].filter(Boolean).sort((a, b) => b - a)[0] || shop.createdAt;
      const intervalHours = shop.settings?.verificationIntervalHours || 3;
      const dueAt = new Date(new Date(latest).getTime() + intervalHours * 3600000);

      if (now >= dueAt) {
        const dedupeKey = `verif-due:${shop._id}:${dueAt.toISOString()}`;
        const inserted = await notificationService.notifyShop(
          shop._id,
          {
            type: 'VERIFICATION_DUE',
            severity: 'warning',
            title: 'Stock verification due',
            message: `Periodic stock verification for ${shop.shopName} is due.`,
            data: { dueAt: dueAt.toISOString() },
          },
          { dedupeKey }
        );
        notificationsCreated += inserted.length;
      }
    } catch (error) {
      console.error(`Verification due check failed for shop ${shop._id}:`, error.message);
    }
  }

  return { shopsProcessed, notificationsCreated };
};

export const notifyVerificationSubmitted = async (verification) => {
  await notificationService.notifyShop(
    verification.shopId,
    {
      type: 'VERIFICATION_PENDING_APPROVAL',
      severity: 'warning',
      title: 'Verification pending approval',
      message: `Stock verification ${verification.verificationNumber} has been submitted for approval.`,
      data: { verificationId: String(verification._id), verificationNumber: verification.verificationNumber },
    },
    { ownerOnly: true, dedupeKey: `verif-submitted:${verification._id}` }
  );
};

export const notifyVerificationApproved = async (verification) => {
  await notificationService.notifyUsers([verification.startedBy], {
    shopId: verification.shopId,
    type: 'VERIFICATION_APPROVED',
    severity: 'info',
    title: 'Verification approved',
    message: `Stock verification ${verification.verificationNumber} was approved.`,
    data: { verificationId: String(verification._id), verificationNumber: verification.verificationNumber },
  });
};

export const notifyVerificationRejected = async (verification) => {
  const note = verification.decisionNote ? ` Note: ${verification.decisionNote}` : '';
  await notificationService.notifyUsers([verification.startedBy], {
    shopId: verification.shopId,
    type: 'VERIFICATION_REJECTED',
    severity: 'warning',
    title: 'Verification rejected',
    message: `Stock verification ${verification.verificationNumber} was rejected.${note}`,
    data: {
      verificationId: String(verification._id),
      verificationNumber: verification.verificationNumber,
      decisionNote: verification.decisionNote || '',
    },
  });
};
