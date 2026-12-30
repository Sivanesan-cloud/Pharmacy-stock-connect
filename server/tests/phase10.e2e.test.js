import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replset, app, User, Shop, Medicine, Inventory, Sale, StockTransaction;
let PurchaseRequest, Quotation, PurchaseOrder, Shipment, GoodsReceipt, StockVerification, ROLES;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://unused';
  process.env.JWT_SECRET = 'phase10-e2e-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CLIENT_URL = 'http://localhost:5173';
  ({ default: app } = await import('../src/app.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: Shop } = await import('../src/models/Shop.js'));
  ({ default: Medicine } = await import('../src/models/Medicine.js'));
  ({ default: Inventory } = await import('../src/models/Inventory.js'));
  ({ default: Sale } = await import('../src/models/Sale.js'));
  ({ default: StockTransaction } = await import('../src/models/StockTransaction.js'));
  ({ default: PurchaseRequest } = await import('../src/models/PurchaseRequest.js'));
  ({ default: Quotation } = await import('../src/models/Quotation.js'));
  ({ default: PurchaseOrder } = await import('../src/models/PurchaseOrder.js'));
  ({ default: Shipment } = await import('../src/models/Shipment.js'));
  ({ default: GoodsReceipt } = await import('../src/models/GoodsReceipt.js'));
  ({ default: StockVerification } = await import('../src/models/StockVerification.js'));
  ({ ROLES } = await import('../src/utils/constants.js'));
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replset) await replset.stop();
});

beforeEach(async () => {
  await Promise.all([User, Shop, Medicine, Inventory, Sale, StockTransaction, PurchaseRequest, Quotation, PurchaseOrder, Shipment, GoodsReceipt, StockVerification].map((model) => model.deleteMany({})));
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const login = async (email) => (await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123' })).body.data.token;
const futureDate = (days) => new Date(Date.now() + days * 86400000).toISOString();

describe('Phase 10 end-to-end journey', () => {
  it('creates a shop, stocks and sells medicine, verifies stock, purchases, receives, and reports it', async () => {
    const admin = await User.create({ name: 'Admin', email: 'phase10-admin@test.local', password: 'Password123', role: ROLES.SUPER_ADMIN });
    const owner = await User.create({ name: 'Owner', email: 'phase10-owner@test.local', password: 'Password123', role: ROLES.OWNER });
    const agent = await User.create({ name: 'Agent', email: 'phase10-agent@test.local', password: 'Password123', role: ROLES.AGENT });
    const distributor = await User.create({ name: 'Distributor', email: 'phase10-dist@test.local', password: 'Password123', role: ROLES.DISTRIBUTOR });
    const employee = await User.create({ name: 'Employee', email: 'phase10-employee@test.local', password: 'Password123', role: ROLES.EMPLOYEE });
    const [adminToken, ownerToken, agentToken, distributorToken, employeeToken] = await Promise.all([admin, owner, agent, distributor, employee].map((u) => login(u.email)));

    const created = await request(app).post('/api/v1/shops').set(auth(adminToken)).send({ shopName: 'E2E Pharmacy', ownerId: String(owner._id) });
    expect(created.status).toBe(201);
    const shopId = created.body.data.shop._id;
    employee.shopIds = [shopId];
    agent.distributorId = distributor._id;
    await Promise.all([employee.save(), agent.save(), Shop.updateOne({ _id: shopId }, { $addToSet: { assignedAgents: agent._id } })]);

    const medicine = await Medicine.create({ medicineName: 'E2E Medicine', dosageForm: 'tablet', gstRatePercent: 12, createdBy: owner._id });
    const added = await request(app).post('/api/v1/inventory').set(auth(ownerToken)).send({ shopId, medicineId: String(medicine._id), batchNumber: 'E2E-OPEN', expiryDate: futureDate(120), purchasePricePaise: 500, mrpPaise: 1200, sellingPricePaise: 1100, availableQuantity: 10 });
    expect(added.status).toBe(201);
    const sold = await request(app).post('/api/v1/sales').set(auth(employeeToken)).set('Idempotency-Key', 'phase10-e2e-sale-01').send({ shopId, items: [{ medicineId: String(medicine._id), quantity: 2 }], paymentMethod: 'upi' });
    expect(sold.status).toBe(201);

    const batch = await Inventory.findOne({ shopId, batchNumber: 'E2E-OPEN' });
    const verification = await request(app).post('/api/v1/verifications').set(auth(employeeToken)).send({ shopId, scope: 'selected', medicineIds: [String(medicine._id)] });
    expect(verification.status).toBe(201);
    const verificationId = verification.body.data.verification._id;
    await request(app).put(`/api/v1/verifications/${verificationId}/counts`).set(auth(employeeToken)).send({ counts: [{ inventoryId: String(batch._id), countedQuantity: 8 }] });
    expect((await request(app).post(`/api/v1/verifications/${verificationId}/submit`).set(auth(employeeToken)).send({})).status).toBe(200);
    expect((await request(app).post(`/api/v1/verifications/${verificationId}/approve`).set(auth(ownerToken)).send({})).status).toBe(200);

    const prRes = await request(app).post('/api/v1/purchase-requests').set(auth(ownerToken)).send({ shopId, items: [{ medicineId: String(medicine._id), requestedQuantity: 4 }] });
    expect(prRes.status).toBe(201);
    const prId = prRes.body.data.purchaseRequest._id;
    expect((await request(app).post(`/api/v1/purchase-requests/${prId}/approve`).set(auth(ownerToken)).send({ agentIds: [String(agent._id)] })).status).toBe(200);
    const quote = await request(app).post(`/api/v1/purchase-requests/${prId}/quotations`).set(auth(agentToken)).send({ deliveryDate: futureDate(3), validUntil: futureDate(8), items: [{ medicineId: String(medicine._id), unitPricePaise: 500, availableQuantity: 4 }] });
    expect(quote.status).toBe(201);
    const accepted = await request(app).post(`/api/v1/quotations/${quote.body.data.quotation._id}/accept`).set(auth(ownerToken));
    expect(accepted.status).toBe(200);
    const orderId = accepted.body.data.order._id;
    const dispatch = await request(app).post(`/api/v1/orders/${orderId}/shipments`).set(auth(distributorToken)).send({ lines: [{ medicineId: String(medicine._id), quantity: 4 }] });
    expect(dispatch.status).toBe(201);
    const receipt = await request(app).post(`/api/v1/shipments/${dispatch.body.data.shipment._id}/receipts`).set(auth(employeeToken)).set('Idempotency-Key', 'phase10-e2e-receipt-01').send({ lines: [{ medicineId: String(medicine._id), batchNumber: 'E2E-RECEIVED', expiryDate: futureDate(180), receivedQuantity: 4, acceptedQuantity: 4, rejectedQuantity: 0, mrpPaise: 1200, sellingPricePaise: 1100 }] });
    expect(receipt.status).toBe(201);
    expect((await request(app).post(`/api/v1/receipts/${receipt.body.data.receipt._id}/confirm`).set(auth(ownerToken)).send({})).status).toBe(200);

    const report = await request(app).get(`/api/v1/reports/purchasing?shopId=${shopId}`).set(auth(ownerToken));
    expect(report.status).toBe(200);
    expect(report.body.data.orders.items).toHaveLength(1);
    expect(report.body.data.orders.items[0].orderNumber).toBe(accepted.body.data.order.orderNumber);
    expect((await StockTransaction.countDocuments({ shopId, transactionType: 'SALE' })).toBe(1));
    expect((await StockTransaction.countDocuments({ shopId, transactionType: 'PURCHASE' })).toBe(1));
  });
});
