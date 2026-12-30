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
let StockTransaction;
let PurchaseRequest;
let Quotation;
let Notification;
let notificationService;
let ROLES;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://unused';
  process.env.JWT_SECRET = 'purchasing-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CLIENT_URL = 'http://localhost:5173';

  ({ default: app } = await import('../src/app.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: Shop } = await import('../src/models/Shop.js'));
  ({ default: Medicine } = await import('../src/models/Medicine.js'));
  ({ default: Inventory } = await import('../src/models/Inventory.js'));
  ({ default: ShopMedicineSettings } = await import('../src/models/ShopMedicineSettings.js'));
  ({ default: StockTransaction } = await import('../src/models/StockTransaction.js'));
  ({ default: PurchaseRequest } = await import('../src/models/PurchaseRequest.js'));
  ({ default: Quotation } = await import('../src/models/Quotation.js'));
  ({ default: Notification } = await import('../src/models/Notification.js'));
  notificationService = await import('../src/services/notificationService.js');
  ({ ROLES } = await import('../src/utils/constants.js'));

  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([
    PurchaseRequest.syncIndexes(),
    Quotation.syncIndexes(),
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
    StockTransaction.deleteMany({}),
    PurchaseRequest.deleteMany({}),
    Quotation.deleteMany({}),
    Notification.deleteMany({}),
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const login = async (email) => {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123' });
  return res.body.data.token;
};

const futureDate = (days) => new Date(Date.now() + days * 86400000).toISOString();

describe('purchasing (phase 8)', () => {
  it('enforces role boundaries (403 for employee/distributor, 404 cross-owner, agent visibility & no stock data)', async () => {
    const admin = await User.create({ name: 'Admin', email: 'p-admin@test.com', password: 'Password123', role: ROLES.SUPER_ADMIN });
    const ownerA = await User.create({ name: 'Owner A', email: 'p-oa@test.com', password: 'Password123', role: ROLES.OWNER });
    const ownerB = await User.create({ name: 'Owner B', email: 'p-ob@test.com', password: 'Password123', role: ROLES.OWNER });
    const emp = await User.create({ name: 'Emp', email: 'p-emp@test.com', password: 'Password123', role: ROLES.EMPLOYEE });
    const dist = await User.create({ name: 'Dist', email: 'p-dist@test.com', password: 'Password123', role: ROLES.DISTRIBUTOR });
    const agent1 = await User.create({ name: 'Agent 1', email: 'p-ag1@test.com', password: 'Password123', role: ROLES.AGENT });
    const agent2 = await User.create({ name: 'Agent 2', email: 'p-ag2@test.com', password: 'Password123', role: ROLES.AGENT });

    const shopA = await Shop.create({ shopName: 'Shop A', ownerId: ownerA._id, assignedAgents: [agent1._id] });
    await Shop.create({ shopName: 'Shop B', ownerId: ownerB._id });
    emp.shopIds = [shopA._id];
    await emp.save();

    const med = await Medicine.create({ medicineName: 'Paracetamol', dosageForm: 'tablet', gstRatePercent: 12, createdBy: ownerA._id });
    await Inventory.create({
      shopId: shopA._id,
      medicineId: med._id,
      batchNumber: 'P-1',
      expiryDate: futureDate(90),
      purchasePricePaise: 500,
      mrpPaise: 1000,
      sellingPricePaise: 900,
      availableQuantity: 2,
    });
    await ShopMedicineSettings.create({ shopId: shopA._id, medicineId: med._id, minimumStock: 10, targetStock: 30 });

    const [adminToken, oaToken, obToken, empToken, distToken, ag1Token, ag2Token] = await Promise.all([
      login(admin.email),
      login(ownerA.email),
      login(ownerB.email),
      login(emp.email),
      login(dist.email),
      login(agent1.email),
      login(agent2.email),
    ]);

    // Link agent1 to distributor via super_admin
    const linkRes = await request(app)
      .patch(`/api/v1/users/${agent1._id}/distributor`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ distributorId: String(dist._id) });
    expect(linkRes.status).toBe(200);
    expect(String(linkRes.body.data.user.distributorId)).toBe(String(dist._id));

    // Employee & Distributor get 403
    expect((await request(app).get(`/api/v1/purchase-requests/shop/${shopA._id}`).set('Authorization', `Bearer ${empToken}`)).status).toBe(403);
    expect((await request(app).get(`/api/v1/purchase-requests/shop/${shopA._id}`).set('Authorization', `Bearer ${distToken}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/agent/purchase-requests').set('Authorization', `Bearer ${empToken}`)).status).toBe(403);

    // Owner A creates draft from low stock
    const createRes = await request(app)
      .post('/api/v1/purchase-requests')
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ shopId: String(shopA._id), fromLowStock: true });
    expect(createRes.status).toBe(201);
    const pr = createRes.body.data.purchaseRequest;
    expect(pr.requestNumber).toMatch(/^PR-\d{4}-\d{2}-\d{6}$/);
    expect(pr.status).toBe('draft');
    expect(pr.items[0].suggestedQuantity).toBe(28);

    // Owner B cannot access Owner A's request -> 404
    expect((await request(app).get(`/api/v1/purchase-requests/${pr._id}`).set('Authorization', `Bearer ${obToken}`)).status).toBe(404);

    // Agent 1 cannot see draft
    expect((await request(app).get(`/api/v1/purchase-requests/${pr._id}`).set('Authorization', `Bearer ${ag1Token}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/agent/purchase-requests').set('Authorization', `Bearer ${ag1Token}`)).body.data.items).toHaveLength(0);

    // Approve with agent1
    const approveRes = await request(app)
      .post(`/api/v1/purchase-requests/${pr._id}/approve`)
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ agentIds: [String(agent1._id)] });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.purchaseRequest.status).toBe('approved');

    // Items cannot change after approval
    const editAfterApprove = await request(app)
      .patch(`/api/v1/purchase-requests/${pr._id}`)
      .set('Authorization', `Bearer ${oaToken}`)
      .send({ items: [{ medicineId: String(med._id), requestedQuantity: 50 }] });
    expect(editAfterApprove.status).toBe(409);

    // Agent 1 sees approved request without stock data
    const ag1View = await request(app).get(`/api/v1/purchase-requests/${pr._id}`).set('Authorization', `Bearer ${ag1Token}`);
    expect(ag1View.status).toBe(200);
    expect(ag1View.body.data.purchaseRequest.items[0].suggestedQuantity).toBeUndefined();
    expect(ag1View.body.data.purchaseRequest.agentIds).toBeUndefined();

    // Unassigned Agent 2 is blocked
    expect((await request(app).get(`/api/v1/purchase-requests/${pr._id}`).set('Authorization', `Bearer ${ag2Token}`)).status).toBe(404);

    // Remove Agent 1 from shop -> immediately blocked
    await Shop.updateOne({ _id: shopA._id }, { $pull: { assignedAgents: agent1._id } });
    expect((await request(app).get(`/api/v1/purchase-requests/${pr._id}`).set('Authorization', `Bearer ${ag1Token}`)).status).toBe(404);
  });

  it('calculates server totals, rejects client totals, supersedes revisions, blocks expired/parallel accepts, and leaves inventory/ledger unchanged', async () => {
    const owner = await User.create({ name: 'Owner', email: 'q-owner@test.com', password: 'Password123', role: ROLES.OWNER });
    const dist = await User.create({ name: 'Dist', email: 'q-dist@test.com', password: 'Password123', role: ROLES.DISTRIBUTOR });
    const agent1 = await User.create({ name: 'Agent 1', email: 'q-ag1@test.com', password: 'Password123', role: ROLES.AGENT, distributorId: dist._id });
    const agent2 = await User.create({ name: 'Agent 2', email: 'q-ag2@test.com', password: 'Password123', role: ROLES.AGENT, distributorId: dist._id });
    const shop = await Shop.create({ shopName: 'Q Shop', ownerId: owner._id, assignedAgents: [agent1._id, agent2._id] });

    const med = await Medicine.create({ medicineName: 'Azithro', dosageForm: 'tablet', gstRatePercent: 12, createdBy: owner._id });
    const batch = await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'Q-1',
      expiryDate: futureDate(90),
      purchasePricePaise: 500,
      mrpPaise: 1000,
      sellingPricePaise: 900,
      availableQuantity: 3,
    });

    const [ownerToken, ag1Token, ag2Token] = await Promise.all([
      login(owner.email),
      login(agent1.email),
      login(agent2.email),
    ]);

    const prRes = await request(app)
      .post('/api/v1/purchase-requests')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ shopId: String(shop._id), items: [{ medicineId: String(med._id), requestedQuantity: 20 }] });
    const prId = prRes.body.data.purchaseRequest._id;

    await request(app)
      .post(`/api/v1/purchase-requests/${prId}/approve`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ agentIds: [String(agent1._id), String(agent2._id)] });

    // Client-supplied totals rejected
    const badQuote = await request(app)
      .post(`/api/v1/purchase-requests/${prId}/quotations`)
      .set('Authorization', `Bearer ${ag1Token}`)
      .send({
        deliveryDate: futureDate(5),
        validUntil: futureDate(10),
        totals: { grandTotalPaise: 1 },
        items: [{ medicineId: String(med._id), unitPricePaise: 1000, availableQuantity: 20 }],
      });
    expect(badQuote.status).toBe(400);

    // Agent 1 submits v1: 20 * 1000 = 20000 taxable, 12% GST = 2400, total = 22400
    const q1Res = await request(app)
      .post(`/api/v1/purchase-requests/${prId}/quotations`)
      .set('Authorization', `Bearer ${ag1Token}`)
      .send({
        deliveryDate: futureDate(5),
        validUntil: futureDate(10),
        items: [{ medicineId: String(med._id), unitPricePaise: 1000, availableQuantity: 20 }],
      });
    expect(q1Res.status).toBe(201);
    const q1Id = q1Res.body.data.quotation._id;
    expect(q1Res.body.data.quotation.totals.taxablePaise).toBe(20000);
    expect(q1Res.body.data.quotation.totals.gstPaise).toBe(2400);
    expect(q1Res.body.data.quotation.totals.grandTotalPaise).toBe(22400);

    // Agent 1 submits revision -> q1 becomes superseded
    const q1RevRes = await request(app)
      .post(`/api/v1/purchase-requests/${prId}/quotations`)
      .set('Authorization', `Bearer ${ag1Token}`)
      .send({
        deliveryDate: futureDate(4),
        validUntil: futureDate(10),
        items: [{ medicineId: String(med._id), unitPricePaise: 900, availableQuantity: 20 }],
      });
    expect(q1RevRes.status).toBe(201);
    const q1RevId = q1RevRes.body.data.quotation._id;
    expect((await Quotation.findById(q1Id)).status).toBe('superseded');

    // Agent 2 submits an expired quotation (force validUntil in past in DB)
    const q2Res = await request(app)
      .post(`/api/v1/purchase-requests/${prId}/quotations`)
      .set('Authorization', `Bearer ${ag2Token}`)
      .send({
        deliveryDate: futureDate(5),
        validUntil: futureDate(10),
        items: [{ medicineId: String(med._id), unitPricePaise: 950, availableQuantity: 20 }],
      });
    const q2Id = q2Res.body.data.quotation._id;
    await Quotation.updateOne({ _id: q2Id }, { $set: { validUntil: new Date('2020-01-01T00:00:00Z') } });

    const expAccept = await request(app)
      .post(`/api/v1/quotations/${q2Id}/accept`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(expAccept.status).toBe(409);
    expect((await Quotation.findById(q2Id)).status).toBe('expired');

    // Notification failure does not break accept; parallel accepts -> 1 succeeds, 1 fails
    vi.spyOn(notificationService, 'notifyUsers').mockRejectedValue(new Error('Notify failed'));
    const q2Fresh = await Quotation.create({
      requestId: prId,
      shopId: shop._id,
      agentId: agent2._id,
      distributorId: dist._id,
      items: q2Res.body.data.quotation.items,
      totals: q2Res.body.data.quotation.totals,
      deliveryDate: new Date(futureDate(5)),
      validUntil: new Date(futureDate(10)),
      status: 'submitted',
    });

    const [a1, a2] = await Promise.all([
      request(app).post(`/api/v1/quotations/${q1RevId}/accept`).set('Authorization', `Bearer ${ownerToken}`),
      request(app).post(`/api/v1/quotations/${q2Fresh._id}/accept`).set('Authorization', `Bearer ${ownerToken}`),
    ]);
    const statuses = [a1.status, a2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Inventory & ledger unchanged
    expect((await Inventory.findById(batch._id)).availableQuantity).toBe(3);
    expect(await StockTransaction.countDocuments({})).toBe(0);
  });
});
