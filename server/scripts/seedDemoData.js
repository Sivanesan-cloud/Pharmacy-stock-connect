import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import Inventory from '../src/models/Inventory.js';
import Medicine from '../src/models/Medicine.js';
import Shop from '../src/models/Shop.js';
import ShopMedicineSettings from '../src/models/ShopMedicineSettings.js';
import StockTransaction from '../src/models/StockTransaction.js';
import User from '../src/models/User.js';
import { ROLES } from '../src/utils/constants.js';

const demoShop = {
  shopName: 'Demo Care Pharmacy',
  registrationNumber: 'DEMO-001',
  city: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600001',
  phone: '9000000000',
};

const demoUsers = [
  { name: 'Demo Owner', email: 'owner@example.com', role: ROLES.OWNER, phone: '9000000001' },
  { name: 'Demo Employee', email: 'employee@example.com', role: ROLES.EMPLOYEE, phone: '9000000002' },
];

const demoMedicines = [
  { name: 'Paracetamol 500 mg', form: 'tablet', schedule: 'none', gst: 5, min: 50, target: 200 },
  { name: 'Amoxicillin 500 mg', form: 'capsule', schedule: 'H', gst: 5, min: 20, target: 100 },
  { name: 'Cetirizine 10 mg', form: 'tablet', schedule: 'none', gst: 5, min: 10, target: 60 },
  { name: 'ORS Sachet', form: 'powder', schedule: 'none', gst: 5, min: 20, target: 80 },
  { name: 'Cough Syrup 100 ml', form: 'syrup', schedule: 'none', gst: 5, min: 10, target: 40 },
  { name: 'Metformin 500 mg', form: 'tablet', schedule: 'H', gst: 5, min: 50, target: 250 },
];

const demoBatches = [
  { medicine: 'Paracetamol 500 mg', batch: 'PCM01', expiry: '2027-03-31', qty: 40, purchasePaise: 1400, mrpPaise: 2200, sellingPaise: 2000 },
  { medicine: 'Paracetamol 500 mg', batch: 'PCM02', expiry: '2027-11-30', qty: 100, purchasePaise: 1400, mrpPaise: 2200, sellingPaise: 2000 },
  { medicine: 'Amoxicillin 500 mg', batch: 'AMX01', expiry: '2027-08-31', qty: 8, purchasePaise: 6000, mrpPaise: 9500, sellingPaise: 9000 },
  { medicine: 'Cetirizine 10 mg', batch: 'CTZ01', expiry: '2027-01-19', qty: 30, purchasePaise: 1200, mrpPaise: 2000, sellingPaise: 1800 },
  { medicine: 'ORS Sachet', batch: 'ORS01', expiry: '2027-12-31', qty: 60, purchasePaise: 1400, mrpPaise: 2100, sellingPaise: 2000 },
  { medicine: 'Cough Syrup 100 ml', batch: 'CGH01', expiry: '2026-11-30', qty: 6, purchasePaise: 6500, mrpPaise: 10500, sellingPaise: 10000 },
  { medicine: 'Cough Syrup 100 ml', batch: 'CGH02', expiry: '2027-09-30', qty: 5, purchasePaise: 6500, mrpPaise: 10500, sellingPaise: 10000 },
  { medicine: 'Metformin 500 mg', batch: 'MET01', expiry: '2028-01-31', qty: 200, purchasePaise: 1600, mrpPaise: 2600, sellingPaise: 2400 },
];

function requireDevelopmentConfiguration() {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Demo data seeding is development-only; set NODE_ENV=development to run it.');
  }
  if (!process.env.SEED_DEMO_PASSWORD || process.env.SEED_DEMO_PASSWORD.length < 8) {
    throw new Error('SEED_DEMO_PASSWORD must be set to at least 8 characters.');
  }
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required.');
}

async function ensureUser(seed, password, shopId) {
  let user = await User.findOne({ email: seed.email });
  if (user) {
    if (user.role !== seed.role) throw new Error(`${seed.email} already exists with a different role.`);
    if (shopId && !user.shopIds.some((id) => String(id) === String(shopId))) {
      user.shopIds.push(shopId);
      await user.save();
    }
    return user;
  }

  user = await User.create({ ...seed, password, ...(shopId ? { shopIds: [shopId] } : {}) });
  return user;
}

async function ensureShop(owner) {
  let shop = await Shop.findOne({ registrationNumber: demoShop.registrationNumber });
  if (shop) {
    if (String(shop.ownerId) !== String(owner._id)) {
      throw new Error(`Shop ${demoShop.registrationNumber} already belongs to a different owner.`);
    }
    return shop;
  }

  return Shop.create({
    shopName: demoShop.shopName,
    registrationNumber: demoShop.registrationNumber,
    ownerId: owner._id,
    phone: demoShop.phone,
    address: {
      city: demoShop.city,
      state: demoShop.state,
      pincode: demoShop.pincode,
    },
  });
}

async function ensureMedicine(seed, owner) {
  const identity = {
    medicineName: seed.name,
    brandName: 'Demo Care',
    strength: '',
    dosageForm: seed.form,
    manufacturer: 'Demo Care',
  };
  let medicine = await Medicine.findOne(identity);
  if (medicine) {
    if (String(medicine.createdBy) !== String(owner._id)) {
      throw new Error(`Medicine ${seed.name} already exists outside the demo owner account.`);
    }
    return medicine;
  }

  medicine = await Medicine.create({
    ...identity,
    scheduleType: seed.schedule,
    gstRatePercent: seed.gst,
    requiresPrescription: ['H', 'H1'].includes(seed.schedule),
    createdBy: owner._id,
  });
  return medicine;
}

async function ensureBatch(seed, shop, medicine) {
  const identity = {
    shopId: shop._id,
    medicineId: medicine._id,
    batchNumber: seed.batch,
  };
  let batch = await Inventory.findOne(identity);
  if (!batch) {
    batch = await Inventory.create({
      ...identity,
      expiryDate: new Date(`${seed.expiry}T00:00:00.000Z`),
      purchasePricePaise: seed.purchasePaise,
      mrpPaise: seed.mrpPaise,
      sellingPricePaise: seed.sellingPaise,
      availableQuantity: seed.qty,
    });
  }

  const openingRowExists = await StockTransaction.exists({
    inventoryId: batch._id,
    transactionType: 'OPENING_STOCK',
  });
  if (!openingRowExists) {
    if (batch.availableQuantity !== seed.qty) {
      throw new Error(`Batch ${seed.batch} exists without an opening ledger row and has a different quantity; refusing to create an inconsistent ledger entry.`);
    }
    await StockTransaction.create({
      shopId: shop._id,
      medicineId: medicine._id,
      inventoryId: batch._id,
      batchNumber: batch.batchNumber,
      transactionType: 'OPENING_STOCK',
      quantityChange: seed.qty,
      previousStock: 0,
      newStock: seed.qty,
      performedBy: shop.ownerId,
      reason: 'Development demo seed opening stock',
    });
  }

  return batch;
}

async function seedDemo() {
  requireDevelopmentConfiguration();
  await connectDB();

  const password = process.env.SEED_DEMO_PASSWORD;
  const owner = await ensureUser(demoUsers[0], password);
  const shop = await ensureShop(owner);
  const employee = await ensureUser(demoUsers[1], password, shop._id);
  const medicinesByName = new Map();

  for (const seed of demoMedicines) {
    const medicine = await ensureMedicine(seed, owner);
    medicinesByName.set(seed.name, medicine);
    await ShopMedicineSettings.updateOne(
      { shopId: shop._id, medicineId: medicine._id },
      { $setOnInsert: { shopId: shop._id, medicineId: medicine._id, minimumStock: seed.min, targetStock: seed.target } },
      { upsert: true },
    );
  }

  for (const seed of demoBatches) {
    await ensureBatch(seed, shop, medicinesByName.get(seed.medicine));
  }

  console.log(`Demo shop ready: ${shop.shopName}`);
  console.log(`Demo owner: ${owner.email}`);
  console.log(`Demo employee: ${employee.email}`);
  console.log(`Seeded ${demoMedicines.length} medicines and ${demoBatches.length} batches.`);
}

try {
  await seedDemo();
} catch (error) {
  console.error('Demo data seeding failed:', error.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
