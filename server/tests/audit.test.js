import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replset;
let app;
let User;
let Shop;
let Medicine;
let Inventory;
let AuditLog;
let ROLES;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://unused';
  process.env.JWT_SECRET = 'audit-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CLIENT_URL = 'http://localhost:5173';

  ({ default: app } = await import('../src/app.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: Shop } = await import('../src/models/Shop.js'));
  ({ default: Medicine } = await import('../src/models/Medicine.js'));
  ({ default: Inventory } = await import('../src/models/Inventory.js'));
  ({ default: AuditLog } = await import('../src/models/AuditLog.js'));
  ({ ROLES } = await import('../src/utils/constants.js'));

  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([AuditLog.syncIndexes(), Inventory.syncIndexes()]);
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
    AuditLog.deleteMany({}),
  ]);
});

const login = async (email, password = 'Password123') => {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return res.body.data?.token;
};

describe('audit logs (phase 10)', () => {
  it('records failed logins, user lifecycle, password change, settings, batch edits, and adjustments without secrets, and enforces role/shop isolation', async () => {
    const admin = await User.create({ name: 'Admin', email: 'a-admin@test.com', password: 'Password123', role: ROLES.SUPER_ADMIN });
    const ownerA = await User.create({ name: 'Owner A', email: 'a-oa@test.com', password: 'Password123', role: ROLES.OWNER });
    const ownerB = await User.create({ name: 'Owner B', email: 'a-ob@test.com', password: 'Password123', role: ROLES.OWNER });
    const shopA = await Shop.create({ shopName: 'Audit Shop A', ownerId: ownerA._id });
    const shopB = await Shop.create({ shopName: 'Audit Shop B', ownerId: ownerB._id });

    // Failed login
    await login(ownerA.email, 'WrongPassword');

    const [adminToken, oaToken, obToken] = await Promise.all([
      login(admin.email),
      login(ownerA.email),
      login(ownerB.email),
    ]);

    // Change password
    await request(app)
      .patch('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ currentPassword: 'Password123', newPassword: 'NewPassword123' });

    // Create & deactivate employee in shopA
    const empRes = await request(app)
      .post(`/api/v1/shops/${shopA._id}/employees`)
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ name: 'Emp', email: 'a-emp@test.com', password: 'Password123' });
    const empId = empRes.body.data.user._id;
    const empToken = await login('a-emp@test.com');

    // Active employee gets 403
    expect((await request(app).get('/api/v1/audit-logs').set('Authorization', `Bearer ${empToken}`)).status).toBe(403);

    await request(app)
      .patch(`/api/v1/shops/${shopA._id}/employees/${empId}`)
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ isActive: false });

    // Shop settings update
    await request(app)
      .patch(`/api/v1/shops/${shopA._id}`)
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ settings: { verificationIntervalHours: 4 } });

    // Batch update & adjust
    const med = await Medicine.create({ medicineName: 'AuditMed', dosageForm: 'tablet', createdBy: ownerA._id });
    const batch = await Inventory.create({
      shopId: shopA._id,
      medicineId: med._id,
      batchNumber: 'AUD-1',
      expiryDate: new Date(Date.now() + 90 * 86400000),
      purchasePricePaise: 100,
      mrpPaise: 200,
      sellingPricePaise: 180,
      availableQuantity: 10,
    });

    await request(app)
      .patch(`/api/v1/inventory/batch/${batch._id}`)
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ sellingPricePaise: 190 });

    await request(app)
      .post(`/api/v1/inventory/batch/${batch._id}/adjust`)
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ quantityChange: -2, transactionType: 'DAMAGE', reason: 'Broken strip' });

    // Owner B cannot see Shop A logs
    const obLogs = await request(app).get('/api/v1/audit-logs').set('Authorization', `Bearer ${obToken}`);
    expect(obLogs.status).toBe(200);
    expect(obLogs.body.data.items).toHaveLength(0);

    // Owner B requesting shopA explicitly -> 403
    expect((await request(app).get(`/api/v1/audit-logs?shopId=${shopA._id}`).set('Authorization', `Bearer ${obToken}`)).status).toBe(403);

    // Owner A sees shopA logs only (not global login/password logs with shopId: null)
    const oaLogs = await request(app).get('/api/v1/audit-logs').set('Authorization', `Bearer ${oaToken}`);
    expect(oaLogs.status).toBe(200);
    const oaActions = oaLogs.body.data.items.map((x) => x.action);
    expect(oaActions).toContain('USER_CREATED');
    expect(oaActions).toContain('USER_STATUS_CHANGED');
    expect(oaActions).toContain('SHOP_SETTINGS_UPDATED');
    expect(oaActions).toContain('BATCH_UPDATED');
    expect(oaActions).toContain('STOCK_ADJUSTED');
    expect(oaActions).not.toContain('LOGIN_FAILED');

    // Super admin sees all including LOGIN_FAILED and PASSWORD_CHANGED
    const adminLogs = await request(app).get('/api/v1/audit-logs').set('Authorization', `Bearer ${adminToken}`);
    expect(adminLogs.status).toBe(200);
    const adminActions = adminLogs.body.data.items.map((x) => x.action);
    expect(adminActions).toContain('LOGIN_FAILED');
    expect(adminActions).toContain('PASSWORD_CHANGED');

    // No secrets in any audit log
    const rawJson = JSON.stringify(adminLogs.body.data.items);
    expect(rawJson).not.toContain('WrongPassword');
    expect(rawJson).not.toContain('NewPassword123');
    expect(rawJson).not.toContain('Password123');
  });
});
