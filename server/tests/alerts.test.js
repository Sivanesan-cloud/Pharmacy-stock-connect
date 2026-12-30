import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replset;
let app;
let User;
let Shop;
let Medicine;
let Inventory;
let ShopMedicineSettings;
let Notification;
let ExpiryAlertState;
let StockVerification;
let JobLock;
let alertService;
let notificationService;
let jobs;
let ROLES;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://unused';
  process.env.JWT_SECRET = 'alerts-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.ENABLE_JOBS = 'true';

  ({ default: app } = await import('../src/app.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: Shop } = await import('../src/models/Shop.js'));
  ({ default: Medicine } = await import('../src/models/Medicine.js'));
  ({ default: Inventory } = await import('../src/models/Inventory.js'));
  ({ default: ShopMedicineSettings } = await import('../src/models/ShopMedicineSettings.js'));
  ({ default: Notification } = await import('../src/models/Notification.js'));
  ({ default: ExpiryAlertState } = await import('../src/models/ExpiryAlertState.js'));
  ({ default: StockVerification } = await import('../src/models/StockVerification.js'));
  ({ default: JobLock } = await import('../src/models/JobLock.js'));
  alertService = await import('../src/services/alertService.js');
  notificationService = await import('../src/services/notificationService.js');
  jobs = await import('../src/jobs/index.js');
  ({ ROLES } = await import('../src/utils/constants.js'));

  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([
    Notification.syncIndexes(),
    ExpiryAlertState.syncIndexes(),
    JobLock.syncIndexes(),
    Inventory.syncIndexes(),
    ShopMedicineSettings.syncIndexes(),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replset) await replset.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Shop.deleteMany({}),
    Medicine.deleteMany({}),
    Inventory.deleteMany({}),
    ShopMedicineSettings.deleteMany({}),
    Notification.deleteMany({}),
    ExpiryAlertState.deleteMany({}),
    StockVerification.deleteMany({}),
    JobLock.deleteMany({}),
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const login = async (email) => {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123' });
  return res.body.data.token;
};

const futureDate = (days) => new Date(Date.now() + days * 86400000);

describe('alerts & jobs', () => {
  it('triggers LOW_STOCK once on threshold crossing, ignores subsequent low sales, resolves on restock, and alerts again on drop', async () => {
    const owner = await User.create({ name: 'Owner', email: 'ls-owner@test.com', password: 'Password123', role: ROLES.OWNER });
    const emp = await User.create({ name: 'Emp', email: 'ls-emp@test.com', password: 'Password123', role: ROLES.EMPLOYEE });
    const otherOwner = await User.create({ name: 'Other', email: 'ls-other@test.com', password: 'Password123', role: ROLES.OWNER });
    const shop = await Shop.create({ shopName: 'LS Shop', ownerId: owner._id });
    await Shop.create({ shopName: 'Other Shop', ownerId: otherOwner._id });
    emp.shopIds = [shop._id];
    await emp.save();

    const med = await Medicine.create({ medicineName: 'Amoxil', dosageForm: 'tablet', createdBy: owner._id });
    const batch = await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'LS-1',
      expiryDate: futureDate(60),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 12,
    });
    // Expired batch should be excluded from total
    await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'LS-EXP',
      expiryDate: futureDate(-5),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 50,
    });
    await ShopMedicineSettings.create({ shopId: shop._id, medicineId: med._id, minimumStock: 10, targetStock: 30 });

    const empToken = await login(emp.email);
    const ownerToken = await login(owner.email);

    // Sale 1: 12 -> 9 (crosses <= 10)
    const sale1 = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${empToken}`)
      .set('Idempotency-Key', 'ls-sale-1')
      .send({ shopId: String(shop._id), items: [{ medicineId: String(med._id), quantity: 3 }], paymentMethod: 'cash' });
    expect(sale1.status).toBe(201);

    let notifs = await Notification.find({ type: 'LOW_STOCK' });
    expect(notifs).toHaveLength(2); // owner + active employee, not otherOwner
    expect(notifs.every((n) => [String(owner._id), String(emp._id)].includes(String(n.userId)))).toBe(true);

    // Sale 2: 9 -> 7 (still low, no new alert)
    const sale2 = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${empToken}`)
      .set('Idempotency-Key', 'ls-sale-2')
      .send({ shopId: String(shop._id), items: [{ medicineId: String(med._id), quantity: 2 }], paymentMethod: 'cash' });
    expect(sale2.status).toBe(201);
    expect(await Notification.countDocuments({ type: 'LOW_STOCK' })).toBe(2);

    // Restock: 7 -> 15 (> 10) -> LOW_STOCK_RESOLVED
    const adj = await request(app)
      .post(`/api/v1/inventory/batch/${batch._id}/adjust`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ quantityChange: 8, transactionType: 'ADJUSTMENT', reason: 'Restocked shelf' });
    expect(adj.status).toBe(200);
    expect(await Notification.countDocuments({ type: 'LOW_STOCK_RESOLVED' })).toBe(2);

    // Drop again: 15 -> 8 -> new LOW_STOCK
    const sale3 = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${empToken}`)
      .set('Idempotency-Key', 'ls-sale-3')
      .send({ shopId: String(shop._id), items: [{ medicineId: String(med._id), quantity: 7 }], paymentMethod: 'cash' });
    expect(sale3.status).toBe(201);
    expect(await Notification.countDocuments({ type: 'LOW_STOCK' })).toBe(4);
  });

  it('fires exactly one LOW_STOCK alert under parallel sales and ignores minimumStock 0 or missing settings', async () => {
    const owner = await User.create({ name: 'Owner', email: 'par-owner@test.com', password: 'Password123', role: ROLES.OWNER });
    const shop = await Shop.create({ shopName: 'Par Shop', ownerId: owner._id });
    const med1 = await Medicine.create({ medicineName: 'ParMed', dosageForm: 'tablet', createdBy: owner._id });
    const medNoSettings = await Medicine.create({ medicineName: 'NoSetMed', dosageForm: 'tablet', createdBy: owner._id });
    const medZeroMin = await Medicine.create({ medicineName: 'ZeroMinMed', dosageForm: 'tablet', createdBy: owner._id });

    await Inventory.create({
      shopId: shop._id,
      medicineId: med1._id,
      batchNumber: 'PAR-1',
      expiryDate: futureDate(60),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 2,
    });
    await ShopMedicineSettings.create({ shopId: shop._id, medicineId: med1._id, minimumStock: 5 });
    await ShopMedicineSettings.create({ shopId: shop._id, medicineId: medZeroMin._id, minimumStock: 0 });

    await Promise.all([
      alertService.evaluateLowStock(shop._id, med1._id),
      alertService.evaluateLowStock(shop._id, med1._id),
      alertService.evaluateLowStock(shop._id, medNoSettings._id),
      alertService.evaluateLowStock(shop._id, medZeroMin._id),
    ]);

    expect(await Notification.countDocuments({ type: 'LOW_STOCK' })).toBe(1);
  });

  it('restores lowStockAlertActive if notification saving fails (reliability rule)', async () => {
    const owner = await User.create({ name: 'Owner', email: 'rel-ls@test.com', password: 'Password123', role: ROLES.OWNER });
    const shop = await Shop.create({ shopName: 'Rel Shop', ownerId: owner._id });
    const med = await Medicine.create({ medicineName: 'RelMed', dosageForm: 'tablet', createdBy: owner._id });
    await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'REL-1',
      expiryDate: futureDate(60),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 2,
    });
    await ShopMedicineSettings.create({ shopId: shop._id, medicineId: med._id, minimumStock: 5 });

    const spy = vi.spyOn(notificationService, 'notifyShop').mockRejectedValueOnce(new Error('DB down'));
    await expect(alertService.evaluateLowStock(shop._id, med._id)).rejects.toThrow('DB down');

    const settingsAfterFail = await ShopMedicineSettings.findOne({ shopId: shop._id, medicineId: med._id });
    expect(settingsAfterFail.lowStockAlertActive).toBe(false);

    spy.mockRestore();
    await alertService.evaluateLowStock(shop._id, med._id);
    const settingsAfterRetry = await ShopMedicineSettings.findOne({ shopId: shop._id, medicineId: med._id });
    expect(settingsAfterRetry.lowStockAlertActive).toBe(true);
    expect(await Notification.countDocuments({ type: 'LOW_STOCK' })).toBe(1);
  });

  it('does not fail or roll back a sale when alerting throws', async () => {
    const owner = await User.create({ name: 'Owner', email: 'fail-alert@test.com', password: 'Password123', role: ROLES.OWNER });
    const shop = await Shop.create({ shopName: 'Fail Alert Shop', ownerId: owner._id });
    const med = await Medicine.create({ medicineName: 'SafeMed', dosageForm: 'tablet', createdBy: owner._id });
    const batch = await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'SAFE-1',
      expiryDate: futureDate(60),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 5,
    });
    await ShopMedicineSettings.create({ shopId: shop._id, medicineId: med._id, minimumStock: 4 });

    vi.spyOn(notificationService, 'notifyShop').mockRejectedValue(new Error('Notification failure'));
    const token = await login(owner.email);

    const res = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'safe-sale-1')
      .send({ shopId: String(shop._id), items: [{ medicineId: String(med._id), quantity: 2 }], paymentMethod: 'cash' });

    expect(res.status).toBe(201);
    expect((await Inventory.findById(batch._id)).availableQuantity).toBe(3);
  });

  it('runs expiry job with window progression, grouping, dedupeKey with batch hash, and ExpiryAlertState updated after save', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T02:30:00.000Z')); // 08:00 IST

    const owner = await User.create({ name: 'Owner', email: 'exp-owner@test.com', password: 'Password123', role: ROLES.OWNER });
    const shop = await Shop.create({ shopName: 'Exp Shop', ownerId: owner._id });
    const med = await Medicine.create({ medicineName: 'ExpMed', dosageForm: 'tablet', createdBy: owner._id });

    await Inventory.create([
      { shopId: shop._id, medicineId: med._id, batchNumber: 'B85', expiryDate: new Date('2026-08-25T00:00:00Z'), purchasePricePaise: 100, mrpPaise: 200, sellingPricePaise: 180, availableQuantity: 5 },
      { shopId: shop._id, medicineId: med._id, batchNumber: 'B55', expiryDate: new Date('2026-07-26T00:00:00Z'), purchasePricePaise: 100, mrpPaise: 200, sellingPricePaise: 180, availableQuantity: 5 },
      { shopId: shop._id, medicineId: med._id, batchNumber: 'B25A', expiryDate: new Date('2026-06-26T00:00:00Z'), purchasePricePaise: 100, mrpPaise: 200, sellingPricePaise: 180, availableQuantity: 5 },
      { shopId: shop._id, medicineId: med._id, batchNumber: 'B25B', expiryDate: new Date('2026-06-27T00:00:00Z'), purchasePricePaise: 100, mrpPaise: 200, sellingPricePaise: 180, availableQuantity: 5 },
      { shopId: shop._id, medicineId: med._id, batchNumber: 'BEXP', expiryDate: new Date('2026-05-20T00:00:00Z'), purchasePricePaise: 100, mrpPaise: 200, sellingPricePaise: 180, availableQuantity: 5 },
      { shopId: shop._id, medicineId: med._id, batchNumber: 'BZERO', expiryDate: new Date('2026-06-10T00:00:00Z'), purchasePricePaise: 100, mrpPaise: 200, sellingPricePaise: 180, availableQuantity: 0 },
    ]);

    // First run
    await alertService.runExpiryAlerts();
    let notifs = await Notification.find({ shopId: shop._id });
    // 4 windows: d90 (1), d60 (1), d30 (grouped 2), expired (1)
    expect(notifs).toHaveLength(4);
    expect(notifs.find((n) => n.data.window === 'd30').data.count).toBe(2);

    // Second run same day -> no duplicates
    await alertService.runExpiryAlerts();
    expect(await Notification.countDocuments({ shopId: shop._id })).toBe(4);

    // New batch added later the same day in d30 -> NOT dropped because dedupeKey hashes batch ids
    await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'B25C',
      expiryDate: new Date('2026-06-25T00:00:00Z'),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 3,
    });
    await alertService.runExpiryAlerts();
    expect(await Notification.countDocuments({ shopId: shop._id })).toBe(5);

    // Advance time 30 days -> B85 (now ~55 days) moves from d90 to d60 and alerts again
    vi.setSystemTime(new Date('2026-07-01T02:30:00.000Z'));
    await alertService.runExpiryAlerts();
    const afterAdvance = await Notification.find({ shopId: shop._id, 'data.window': 'd60' });
    expect(afterAdvance.length).toBeGreaterThanOrEqual(2);
  });

  it('does not update ExpiryAlertState if notification saving fails (reliability rule)', async () => {
    const owner = await User.create({ name: 'Owner', email: 'exp-rel@test.com', password: 'Password123', role: ROLES.OWNER });
    const shop = await Shop.create({ shopName: 'Exp Rel Shop', ownerId: owner._id });
    const med = await Medicine.create({ medicineName: 'ExpRelMed', dosageForm: 'tablet', createdBy: owner._id });
    const batch = await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'EREL-1',
      expiryDate: futureDate(20),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 5,
    });

    vi.spyOn(notificationService, 'notifyShop').mockRejectedValueOnce(new Error('Insert failed'));
    await alertService.runExpiryAlerts();
    expect(await ExpiryAlertState.findOne({ inventoryId: batch._id })).toBeNull();
  });

  it('handles verification due (operating hours, draft check, once per cycle) and verification events', async () => {
    const owner = await User.create({ name: 'Owner', email: 'v-owner@test.com', password: 'Password123', role: ROLES.OWNER });
    const emp = await User.create({ name: 'Emp', email: 'v-emp@test.com', password: 'Password123', role: ROLES.EMPLOYEE });
    const shop = await Shop.create({
      shopName: 'V Shop',
      ownerId: owner._id,
      createdAt: new Date('2026-06-01T00:00:00Z'),
      settings: { verificationIntervalHours: 3, operatingHours: { start: '09:00', end: '21:00' } },
    });
    emp.shopIds = [shop._id];
    await emp.save();

    // Outside operating hours (07:00 IST = 01:30 UTC) -> no alert
    await alertService.runVerificationDueAlerts(new Date('2026-06-01T01:30:00Z'));
    expect(await Notification.countDocuments({ type: 'VERIFICATION_DUE' })).toBe(0);

    // Inside operating hours (10:00 IST = 04:30 UTC), due -> 1 alert per recipient
    await alertService.runVerificationDueAlerts(new Date('2026-06-01T04:30:00Z'));
    expect(await Notification.countDocuments({ type: 'VERIFICATION_DUE' })).toBe(2);

    // Run again same cycle -> no duplicate
    await alertService.runVerificationDueAlerts(new Date('2026-06-01T05:00:00Z'));
    expect(await Notification.countDocuments({ type: 'VERIFICATION_DUE' })).toBe(2);

    // Submit / approve / reject events
    const med = await Medicine.create({ medicineName: 'VMed', dosageForm: 'tablet', createdBy: owner._id });
    await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'V-1',
      expiryDate: futureDate(60),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 10,
    });

    const empToken = await login(emp.email);
    const ownerToken = await login(owner.email);

    const startRes = await request(app)
      .post('/api/v1/verifications')
      .set('Authorization', `Bearer ${empToken}`)
      .send({ shopId: String(shop._id), scope: 'all' });
    const verId = startRes.body.data.verification._id;
    const invId = startRes.body.data.verification.lines[0].inventoryId;

    await request(app)
      .put(`/api/v1/verifications/${verId}/counts`)
      .set('Authorization', `Bearer ${empToken}`)
      .send({ counts: [{ inventoryId: invId, countedQuantity: 10 }] });

    const submitRes = await request(app)
      .post(`/api/v1/verifications/${verId}/submit`)
      .set('Authorization', `Bearer ${empToken}`);
    expect(submitRes.status).toBe(200);

    const pendingNotifs = await Notification.find({ type: 'VERIFICATION_PENDING_APPROVAL' });
    expect(pendingNotifs).toHaveLength(1);
    expect(String(pendingNotifs[0].userId)).toBe(String(owner._id));

    const rejectRes = await request(app)
      .post(`/api/v1/verifications/${verId}/reject`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ decisionNote: 'Recount shelf 2' });
    expect(rejectRes.status).toBe(200);

    const rejectNotifs = await Notification.find({ type: 'VERIFICATION_REJECTED' });
    expect(rejectNotifs).toHaveLength(1);
    expect(String(rejectNotifs[0].userId)).toBe(String(emp._id));
    expect(rejectNotifs[0].message).toContain('Recount shelf 2');
  });

  it('prevents duplicate job execution with JobLock on simultaneous runs', async () => {
    const [r1, r2] = await Promise.all([
      jobs.runExpiryJob('test-tick-1'),
      jobs.runExpiryJob('test-tick-1'),
    ]);
    const skippedCount = [r1, r2].filter((r) => r.skipped).length;
    expect(skippedCount).toBe(1);
  });
});
