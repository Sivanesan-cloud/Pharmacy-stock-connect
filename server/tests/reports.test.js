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
let Sale;
let StockTransaction;
let StockVerification;
let PurchaseOrder;
let GoodsReceipt;
let csvUtil;
let ROLES;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://unused';
  process.env.JWT_SECRET = 'reports-test-secret';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.CLIENT_URL = 'http://localhost:5173';

  ({ default: app } = await import('../src/app.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: Shop } = await import('../src/models/Shop.js'));
  ({ default: Medicine } = await import('../src/models/Medicine.js'));
  ({ default: Inventory } = await import('../src/models/Inventory.js'));
  ({ default: Sale } = await import('../src/models/Sale.js'));
  ({ default: StockTransaction } = await import('../src/models/StockTransaction.js'));
  ({ default: StockVerification } = await import('../src/models/StockVerification.js'));
  ({ default: PurchaseOrder } = await import('../src/models/PurchaseOrder.js'));
  ({ default: GoodsReceipt } = await import('../src/models/GoodsReceipt.js'));
  csvUtil = await import('../src/utils/csv.js');
  ({ ROLES } = await import('../src/utils/constants.js'));

  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([Sale.syncIndexes(), Inventory.syncIndexes()]);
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
    Sale.deleteMany({}),
    StockTransaction.deleteMany({}),
    StockVerification.deleteMany({}),
    PurchaseOrder.deleteMany({}),
    GoodsReceipt.deleteMany({}),
  ]);
});

const login = async (email) => {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123' });
  return res.body.data.token;
};

describe('reports & CSV export (phase 10)', () => {
  it('escapes formula prefixes in CSV while keeping real negative numbers as numbers', () => {
    expect(csvUtil.escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(csvUtil.escapeCsvCell('+SUM(A1)')).toBe("'+SUM(A1)");
    expect(csvUtil.escapeCsvCell('-1+1')).toBe("'-1+1");
    expect(csvUtil.escapeCsvCell('@evil')).toBe("'@evil");
    expect(csvUtil.escapeCsvCell('\tcmd')).toBe("'\tcmd");
    expect(csvUtil.escapeCsvCell(-42)).toBe('-42');
    expect(csvUtil.escapeCsvCell(0)).toBe('0');
  });

  it('computes accurate report totals, enforces date boundaries, shop isolation, and role access', async () => {
    const ownerA = await User.create({ name: 'Owner A', email: 'r-oa@test.com', password: 'Password123', role: ROLES.OWNER });
    const ownerB = await User.create({ name: 'Owner B', email: 'r-ob@test.com', password: 'Password123', role: ROLES.OWNER });
    const emp = await User.create({ name: 'Emp', email: 'r-emp@test.com', password: 'Password123', role: ROLES.EMPLOYEE });
    const shopA = await Shop.create({ shopName: 'Rep Shop A', ownerId: ownerA._id });
    const shopB = await Shop.create({ shopName: 'Rep Shop B', ownerId: ownerB._id });
    emp.shopIds = [shopA._id];
    await emp.save();

    const med1 = await Medicine.create({ medicineName: '=FormulaMed', dosageForm: 'tablet', gstRatePercent: 12, createdBy: ownerA._id });
    const med2 = await Medicine.create({ medicineName: 'SlowMed', dosageForm: 'tablet', gstRatePercent: 5, createdBy: ownerA._id });

    // Active batch (5 * 500 = 2500 purchase, 5 * 1000 = 5000 selling) + Expired batch (2 * 500 = 1000 purchase)
    const activeBatch = await Inventory.create({
      shopId: shopA._id,
      medicineId: med2._id,
      batchNumber: 'ACT-1',
      expiryDate: new Date(Date.now() + 90 * 86400000),
      purchasePricePaise: 500,
      mrpPaise: 1200,
      sellingPricePaise: 1000,
      availableQuantity: 5,
    });
    const expiredBatch = await Inventory.create({
      shopId: shopA._id,
      medicineId: med1._id,
      batchNumber: 'EXP-1',
      expiryDate: new Date(Date.now() - 5 * 86400000),
      purchasePricePaise: 500,
      mrpPaise: 1200,
      sellingPricePaise: 1000,
      availableQuantity: 2,
    });

    // Sale in range: 2026-06-15 23:30 IST = 2026-06-15T18:00:00Z
    await Sale.create({
      shopId: shopA._id,
      employeeId: emp._id,
      invoiceNumber: 'INV-2026-27-000001',
      idempotencyKey: 'rep-sale-1',
      paymentMethod: 'upi',
      subtotalTaxablePaise: 1000,
      totalGstPaise: 120,
      grandTotalPaise: 1120,
      createdAt: new Date('2026-06-15T18:00:00.000Z'),
      items: [
        {
          inventoryId: activeBatch._id,
          medicineId: med1._id,
          medicineName: '=FormulaMed',
          quantity: 2,
          unitPricePaise: 560,
          mrpPaise: 600,
          gstRatePercent: 12,
          taxablePaise: 1000,
          cgstPaise: 60,
          sgstPaise: 60,
          lineTotalPaise: 1120,
        },
      ],
    });

    // Write-off in range
    await StockTransaction.create({
      shopId: shopA._id,
      medicineId: med1._id,
      inventoryId: expiredBatch._id,
      batchNumber: 'EXP-1',
      transactionType: 'EXPIRY',
      quantityChange: -3,
      previousStock: 5,
      newStock: 2,
      performedBy: ownerA._id,
      reason: 'Expired on shelf',
      createdAt: new Date('2026-06-15T10:00:00.000Z'),
    });

    // Shop B sale (must be excluded for Owner A)
    await Sale.create({
      shopId: shopB._id,
      employeeId: ownerB._id,
      invoiceNumber: 'INV-2026-27-000099',
      idempotencyKey: 'rep-sale-b',
      paymentMethod: 'cash',
      subtotalTaxablePaise: 5000,
      totalGstPaise: 600,
      grandTotalPaise: 5600,
      createdAt: new Date('2026-06-15T10:00:00.000Z'),
      items: [],
    });

    const [oaToken, obToken, empToken] = await Promise.all([
      login(ownerA.email),
      login(ownerB.email),
      login(emp.email),
    ]);

    // Employee gets 403
    expect((await request(app).get('/api/v1/reports/sales').set('Authorization', `Bearer ${empToken}`)).status).toBe(403);

    // Owner B cannot query Shop A -> 403
    expect((await request(app).get(`/api/v1/reports/sales?shopId=${shopA._id}`).set('Authorization', `Bearer ${obToken}`)).status).toBe(403);

    // Max 366 days enforced -> 400
    const tooLong = await request(app)
      .get('/api/v1/reports/sales?from=2025-01-01&to=2026-06-01')
      .set('Authorization', `Bearer ${oaToken}`);
    expect(tooLong.status).toBe(400);

    // Sales report (Asia/Kolkata date boundary: 2026-06-15)
    const salesRes = await request(app)
      .get('/api/v1/reports/sales?from=2026-06-15&to=2026-06-15')
      .set('Authorization', `Bearer ${oaToken}`);
    expect(salesRes.status).toBe(200);
    expect(salesRes.body.data.byPeriod).toHaveLength(1);
    expect(salesRes.body.data.byPeriod[0].period).toBe('2026-06-15');
    expect(salesRes.body.data.byPeriod[0].grandTotalPaise).toBe(1120);
    expect(salesRes.body.data.byPaymentMethod[0].paymentMethod).toBe('upi');

    // GST report
    const gstRes = await request(app)
      .get('/api/v1/reports/gst?from=2026-06-15&to=2026-06-15')
      .set('Authorization', `Bearer ${oaToken}`);
    expect(gstRes.body.data.byRate[0]).toMatchObject({
      gstRatePercent: 12,
      taxablePaise: 1000,
      cgstPaise: 60,
      sgstPaise: 60,
      totalGstPaise: 120,
    });

    // Stock valuation (expired apart)
    const valRes = await request(app)
      .get('/api/v1/reports/stock-valuation')
      .set('Authorization', `Bearer ${oaToken}`);
    expect(valRes.body.data.active.purchaseValuePaise).toBe(2500);
    expect(valRes.body.data.active.sellingValuePaise).toBe(5000);
    expect(valRes.body.data.expired.purchaseValuePaise).toBe(1000);

    // Write-offs
    const woRes = await request(app)
      .get('/api/v1/reports/write-offs?from=2026-06-15&to=2026-06-15')
      .set('Authorization', `Bearer ${oaToken}`);
    expect(woRes.body.data.totalValuePaise).toBe(1500);

    // CSV export escapes formula-prefixed medicine name
    const csvRes = await request(app)
      .get('/api/v1/reports/medicine-movement?from=2026-06-15&to=2026-06-15&format=csv')
      .set('Authorization', `Bearer ${oaToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain("'=FormulaMed");
  });
});
