import 'dotenv/config';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Shop from '../src/models/Shop.js';
import Medicine from '../src/models/Medicine.js';
import Inventory from '../src/models/Inventory.js';
import ShopMedicineSettings from '../src/models/ShopMedicineSettings.js';
import StockVerification from '../src/models/StockVerification.js';
import { ROLES } from '../src/utils/constants.js';
import { evaluateLowStock, runExpiryAlerts } from '../src/services/alertService.js';

if (env.NODE_ENV === 'production') throw new Error('Demo data seeding is disabled in production');
if (!process.env.SEED_DEMO_PASSWORD) throw new Error('SEED_DEMO_PASSWORD is required');
await connectDB();
const password = process.env.SEED_DEMO_PASSWORD;
let owner = await User.findOne({ email: 'demo.owner@pharmastock.local' });
if (!owner) owner = await User.create({ name: 'Demo Owner', email: 'demo.owner@pharmastock.local', password, role: ROLES.OWNER, phone: '9876543210' });
let shop = await Shop.findOne({ registrationNumber: 'DEMO-PHARMACY-001' });
if (!shop) shop = await Shop.create({ shopName: 'Demo Pharmacy', registrationNumber: 'DEMO-PHARMACY-001', ownerId: owner._id, phone: '9876543210', address: { line1: 'Demo Street', city: 'Chennai', state: 'Tamil Nadu', pincode: '600001' } });
let employee = await User.findOne({ email: 'demo.employee@pharmastock.local' });
if (!employee) employee = await User.create({ name: 'Demo Employee', email: 'demo.employee@pharmastock.local', password, role: ROLES.EMPLOYEE, phone: '9876543211', shopIds: [shop._id] });
const catalogue = ['Paracetamol','Amoxicillin','Cetirizine','Azithromycin','Pantoprazole','Metformin','Amlodipine','ORS Powder','Cough Syrup','Vitamin D3'];
const medicines = [];
for (const [index, medicineName] of catalogue.entries()) {
  let medicine = await Medicine.findOne({ medicineName, createdBy: owner._id });
  if (!medicine) medicine = await Medicine.create({ medicineName, brandName: `Demo ${medicineName}`, strength: index % 2 ? '500mg' : '10mg', dosageForm: index === 8 ? 'syrup' : index === 7 ? 'powder' : 'tablet', createdBy: owner._id });
  medicines.push(medicine);
}
const date = (days) => new Date(Date.now() + days * 86400000);
const batches = [[medicines[0], 'DEMO-PCM-OLD', date(-5), 3], [medicines[0], 'DEMO-PCM-NEW', date(365), 5], [medicines[1], 'DEMO-AMX-20', date(20), 8], [medicines[2], 'DEMO-CET-365', date(365), 25], [medicines[3], 'DEMO-AZI-365', date(365), 4]];
for (const [medicine, batchNumber, expiryDate, availableQuantity] of batches) await Inventory.updateOne({ shopId: shop._id, medicineId: medicine._id, batchNumber }, { $setOnInsert: { shopId: shop._id, medicineId: medicine._id, batchNumber, expiryDate, purchasePricePaise: 5000, mrpPaise: 7500, sellingPricePaise: 6500, availableQuantity, isActive: true } }, { upsert: true });
for (const medicine of medicines.slice(0, 5)) await ShopMedicineSettings.updateOne({ shopId: shop._id, medicineId: medicine._id }, { $setOnInsert: { shopId: shop._id, medicineId: medicine._id, minimumStock: 10, targetStock: 30 } }, { upsert: true });
for (const medicine of medicines.slice(0, 4)) await evaluateLowStock(shop._id, medicine._id);
await runExpiryAlerts();
if (!await StockVerification.exists({ shopId: shop._id, verificationNumber: 'VER-DEMO-000001' })) {
  const demoBatches = await Inventory.find({ shopId: shop._id }).limit(2).populate('medicineId');
  if (demoBatches.length === 2) {
    const lines = demoBatches.map((batch, index) => { const variance = index === 0 ? -1 : 1; return { inventoryId: batch._id, medicineId: batch.medicineId._id, medicineName: batch.medicineId.medicineName, brandName: batch.medicineId.brandName, strength: batch.medicineId.strength, batchNumber: batch.batchNumber, expiryDate: batch.expiryDate, purchasePricePaise: batch.purchasePricePaise, systemQuantityAtStart: batch.availableQuantity, countedQuantity: Math.max(0, batch.availableQuantity + variance), systemQuantityAtSubmit: batch.availableQuantity, variance, varianceValuePaise: variance * batch.purchasePricePaise, reason: index === 0 ? 'damaged' : 'data_entry_error', lineStatus: 'variance' }; });
    await StockVerification.create({ shopId: shop._id, verificationNumber: 'VER-DEMO-000001', status: 'submitted', scope: 'selected', startedBy: employee._id, startedAt: new Date(), submittedAt: new Date(), lines, totals: { linesCounted: lines.length, linesWithVariance: lines.length, totalShortage: 1, totalSurplus: 1, netVarianceValuePaise: 0 } });
  }
}
console.log(`Demo owner: ${owner.email}`);
console.log(`Demo employee: ${employee.email}`);
process.exit(0);
