import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import Quotation from '../src/models/Quotation.js';
import PurchaseRequest from '../src/models/PurchaseRequest.js';
import { createOrderFromAcceptedQuotation } from '../src/services/orderService.js';

await connectDB();

const acceptedQuotations = await Quotation.find({ status: 'accepted' });
let createdCount = 0;

for (const quotation of acceptedQuotations) {
  const pr = await PurchaseRequest.findById(quotation.requestId);
  if (!pr) continue;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await createOrderFromAcceptedQuotation(session, quotation, pr);
      if (order) createdCount++;
    });
  } finally {
    await session.endSession();
  }
}

console.log(`Processed ${acceptedQuotations.length} accepted quotations (orders ensured: ${createdCount}).`);
process.exit(0);
