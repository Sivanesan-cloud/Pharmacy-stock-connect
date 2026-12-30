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
let PurchaseOrder;
let Shipment;
let GoodsReceipt;
let Notification;
let ROLES;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://unused';
  process.env.JWT_SECRET = 'orders-test-secret';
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
  ({ default: PurchaseOrder } = await import('../src/models/PurchaseOrder.js'));
  ({ default: Shipment } = await import('../src/models/Shipment.js'));
  ({ default: GoodsReceipt } = await import('../src/models/GoodsReceipt.js'));
  ({ default: Notification } = await import('../src/models/Notification.js'));
  ({ ROLES } = await import('../src/utils/constants.js'));

  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([
    PurchaseOrder.syncIndexes(),
    GoodsReceipt.syncIndexes(),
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
    PurchaseOrder.deleteMany({}),
    Shipment.deleteMany({}),
    GoodsReceipt.deleteMany({}),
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

const setupAcceptedOrder = async () => {
  const owner = await User.create({ name: 'Owner', email: 'o-owner@test.com', password: 'Password123', role: ROLES.OWNER });
  const emp = await User.create({ name: 'Emp', email: 'o-emp@test.com', password: 'Password123', role: ROLES.EMPLOYEE });
  const dist1 = await User.create({ name: 'Dist 1', email: 'o-dist1@test.com', password: 'Password123', role: ROLES.DISTRIBUTOR });
  const dist2 = await User.create({ name: 'Dist 2', email: 'o-dist2@test.com', password: 'Password123', role: ROLES.DISTRIBUTOR });
  const agent = await User.create({ name: 'Agent', email: 'o-agent@test.com', password: 'Password123', role: ROLES.AGENT, distributorId: dist1._id });
  const shop = await Shop.create({ shopName: 'Order Shop', ownerId: owner._id, assignedAgents: [agent._id] });
  emp.shopIds = [shop._id];
  await emp.save();

  const med = await Medicine.create({ medicineName: 'Cefixime', dosageForm: 'tablet', gstRatePercent: 12, createdBy: owner._id });
  await ShopMedicineSettings.create({ shopId: shop._id, medicineId: med._id, minimumStock: 10, targetStock: 30, lowStockAlertActive: true });

  const [ownerToken, empToken, dist1Token, dist2Token, agentToken] = await Promise.all([
    login(owner.email),
    login(emp.email),
    login(dist1.email),
    login(dist2.email),
    login(agent.email),
  ]);

  const prRes = await request(app)
    .post('/api/v1/purchase-requests')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ shopId: String(shop._id), items: [{ medicineId: String(med._id), requestedQuantity: 20 }] });
  const prId = prRes.body.data.purchaseRequest._id;

  await request(app)
    .post(`/api/v1/purchase-requests/${prId}/approve`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ agentIds: [String(agent._id)] });

  const qRes = await request(app)
    .post(`/api/v1/purchase-requests/${prId}/quotations`)
    .set('Authorization', `Bearer ${agentToken}`)
    .send({
      deliveryDate: futureDate(5),
      validUntil: futureDate(10),
      items: [{ medicineId: String(med._id), unitPricePaise: 1000, availableQuantity: 20 }],
    });

  const acceptRes = await request(app)
    .post(`/api/v1/quotations/${qRes.body.data.quotation._id}/accept`)
    .set('Authorization', `Bearer ${ownerToken}`);

  return {
    owner,
    emp,
    dist1,
    dist2,
    agent,
    shop,
    med,
    ownerToken,
    empToken,
    dist1Token,
    dist2Token,
    agentToken,
    order: acceptRes.body.data.order,
  };
};

describe('orders, dispatch, and receipts (phase 9)', () => {
  it('enforces isolation, blocks over-dispatch, over-receipt, expired batches, and employee confirm, and resolves low-stock on confirm', async () => {
    const { shop, med, ownerToken, empToken, dist1Token, dist2Token, agentToken, order } = await setupAcceptedOrder();

    expect(order.orderNumber).toMatch(/^PO-\d{4}-\d{2}-\d{6}$/);
    expect(order.status).toBe('placed');

    // Agents get 403
    expect((await request(app).get(`/api/v1/orders/${order._id}`).set('Authorization', `Bearer ${agentToken}`)).status).toBe(403);

    // Dist 2 cannot see Dist 1's order -> 404
    expect((await request(app).get(`/api/v1/orders/${order._id}`).set('Authorization', `Bearer ${dist2Token}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/distributor/orders').set('Authorization', `Bearer ${dist2Token}`)).body.data.items).toHaveLength(0);

    // Over-dispatch blocked
    const overDisp = await request(app)
      .post(`/api/v1/orders/${order._id}/shipments`)
      .set('Authorization', `Bearer ${dist1Token}`)
      .send({ lines: [{ medicineId: String(med._id), quantity: 25 }] });
    expect(overDisp.status).toBe(409);

    // Partial dispatch (15 of 20)
    const disp1 = await request(app)
      .post(`/api/v1/orders/${order._id}/shipments`)
      .set('Authorization', `Bearer ${dist1Token}`)
      .send({ lines: [{ medicineId: String(med._id), quantity: 15 }] });
    expect(disp1.status).toBe(201);
    const ship1Id = disp1.body.data.shipment._id;

    // No stock change before confirmation
    expect(await Inventory.countDocuments({ shopId: shop._id })).toBe(0);

    // Over-receipt blocked
    const overRec = await request(app)
      .post(`/api/v1/shipments/${ship1Id}/receipts`)
      .set('Authorization', `Bearer ${empToken}`)
      .set('Idempotency-Key', 'rec-over-0001')
      .send({
        lines: [{
          medicineId: String(med._id),
          batchNumber: 'B1',
          expiryDate: futureDate(180),
          receivedQuantity: 16,
          acceptedQuantity: 16,
          rejectedQuantity: 0,
          mrpPaise: 1500,
          sellingPricePaise: 1400,
        }],
      });
    expect(overRec.status).toBe(400);

    // Expired batch refused
    const expRec = await request(app)
      .post(`/api/v1/shipments/${ship1Id}/receipts`)
      .set('Authorization', `Bearer ${empToken}`)
      .set('Idempotency-Key', 'rec-exp-0001')
      .send({
        lines: [{
          medicineId: String(med._id),
          batchNumber: 'B1',
          expiryDate: futureDate(-2),
          receivedQuantity: 15,
          acceptedQuantity: 15,
          rejectedQuantity: 0,
          mrpPaise: 1500,
          sellingPricePaise: 1400,
        }],
      });
    expect(expRec.status).toBe(400);

    // Multi-batch delivery (8 + 5 = 13 received, 2 short with reason)
    const multiRec = await request(app)
      .post(`/api/v1/shipments/${ship1Id}/receipts`)
      .set('Authorization', `Bearer ${empToken}`)
      .set('Idempotency-Key', 'rec-multi-0001')
      .send({
        lines: [
          {
            medicineId: String(med._id),
            batchNumber: 'B-MULTI-1',
            expiryDate: futureDate(180),
            receivedQuantity: 8,
            acceptedQuantity: 8,
            rejectedQuantity: 0,
            mrpPaise: 1500,
            sellingPricePaise: 1400,
          },
          {
            medicineId: String(med._id),
            batchNumber: 'B-MULTI-2',
            expiryDate: futureDate(200),
            receivedQuantity: 5,
            acceptedQuantity: 4,
            rejectedQuantity: 1,
            mrpPaise: 1500,
            sellingPricePaise: 1400,
            discrepancyReason: '1 damaged strip, 2 short in box',
          },
        ],
      });
    expect(multiRec.status).toBe(201);
    const receiptId = multiRec.body.data.receipt._id;

    // Employee cannot confirm -> 403
    expect((await request(app).post(`/api/v1/receipts/${receiptId}/confirm`).set('Authorization', `Bearer ${empToken}`).send({})).status).toBe(403);

    // Still no stock change before owner confirms
    expect(await Inventory.countDocuments({ shopId: shop._id })).toBe(0);

    // Parallel confirms -> exactly one succeeds (200), other gets 409, stock added once (8 + 4 = 12)
    const [c1, c2] = await Promise.all([
      request(app).post(`/api/v1/receipts/${receiptId}/confirm`).set('Authorization', `Bearer ${ownerToken}`).send({}),
      request(app).post(`/api/v1/receipts/${receiptId}/confirm`).set('Authorization', `Bearer ${ownerToken}`).send({}),
    ]);
    expect([c1.status, c2.status].sort()).toEqual([200, 409]);

    const batches = await Inventory.find({ shopId: shop._id });
    expect(batches).toHaveLength(2);
    expect(batches.reduce((s, b) => s + b.availableQuantity, 0)).toBe(12);

    // PURCHASE ledger rows created
    const ledger = await StockTransaction.find({ shopId: shop._id, transactionType: 'PURCHASE' });
    expect(ledger).toHaveLength(2);

    // Low-stock alert resolved (12 > 10)
    const settings = await ShopMedicineSettings.findOne({ shopId: shop._id, medicineId: med._id });
    expect(settings.lowStockAlertActive).toBe(false);
    expect(await Notification.countDocuments({ type: 'LOW_STOCK_RESOLVED' })).toBeGreaterThanOrEqual(1);

    // Rejected (1) + short (2) became outstanding again (20 - 12 = 8 outstanding)
    const orderAfter = await PurchaseOrder.findById(order._id);
    expect(orderAfter.status).toBe('partially_received');
    expect(orderAfter.items[0].dispatchedQuantity).toBe(12);
    expect(orderAfter.items[0].acceptedQuantity).toBe(12);

    // Distributor can re-dispatch the remaining 8
    const disp2 = await request(app)
      .post(`/api/v1/orders/${order._id}/shipments`)
      .set('Authorization', `Bearer ${dist1Token}`)
      .send({ lines: [{ medicineId: String(med._id), quantity: 8 }] });
    expect(disp2.status).toBe(201);
  });

  it('rolls back fully on batch conflict and supports receipt rejection + order cancel', async () => {
    const { shop, med, ownerToken, empToken, dist1Token, order } = await setupAcceptedOrder();

    // Create existing batch B-CONFLICT with MRP 1200
    await Inventory.create({
      shopId: shop._id,
      medicineId: med._id,
      batchNumber: 'B-CONFLICT',
      expiryDate: futureDate(180),
      purchasePricePaise: 900,
      mrpPaise: 1200,
      sellingPricePaise: 1100,
      availableQuantity: 5,
    });

    // Cancel works when placed (test on a separate order or test rejection first)
    const disp = await request(app)
      .post(`/api/v1/orders/${order._id}/shipments`)
      .set('Authorization', `Bearer ${dist1Token}`)
      .send({ lines: [{ medicineId: String(med._id), quantity: 5 }] });
    const shipId = disp.body.data.shipment._id;

    // Cannot cancel order with shipments
    const badCancel = await request(app)
      .post(`/api/v1/orders/${order._id}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ cancelReason: 'Too late' });
    expect(badCancel.status).toBe(409);

    // Record receipt with conflicting MRP 1500
    const rec = await request(app)
      .post(`/api/v1/shipments/${shipId}/receipts`)
      .set('Authorization', `Bearer ${empToken}`)
      .set('Idempotency-Key', 'rec-conflict-001')
      .send({
        lines: [{
          medicineId: String(med._id),
          batchNumber: 'B-CONFLICT',
          expiryDate: futureDate(180),
          receivedQuantity: 5,
          acceptedQuantity: 5,
          rejectedQuantity: 0,
          mrpPaise: 1500,
          sellingPricePaise: 1400,
        }],
      });
    const recId = rec.body.data.receipt._id;

    // Confirm fails with 409 and rolls back receipt status & inventory
    const conf = await request(app)
      .post(`/api/v1/receipts/${recId}/confirm`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({});
    expect(conf.status).toBe(409);
    expect((await GoodsReceipt.findById(recId)).status).toBe('pending');
    expect((await Inventory.findOne({ shopId: shop._id, batchNumber: 'B-CONFLICT' })).availableQuantity).toBe(5);
    expect(await StockTransaction.countDocuments({ transactionType: 'PURCHASE' })).toBe(0);

    // Reject receipt -> shipment returns to dispatched
    const rej = await request(app)
      .post(`/api/v1/receipts/${recId}/reject`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ decisionNote: 'Wrong MRP entered' });
    expect(rej.status).toBe(200);
    expect((await Shipment.findById(shipId)).status).toBe('dispatched');
  });
});
