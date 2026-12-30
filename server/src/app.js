import express from 'express';
import mongoose from 'mongoose';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import { env } from './config/env.js';
import authRoutes from './routes/authRoutes.js';
import shopRoutes from './routes/shopRoutes.js';
import userRoutes from './routes/userRoutes.js';
import medicineRoutes from './routes/medicineRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import saleRoutes from './routes/saleRoutes.js';
import verificationRoutes from './routes/verificationRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import adminJobRoutes from './routes/adminJobRoutes.js';
import purchaseRequestRoutes from './routes/purchaseRequestRoutes.js';
import quotationRoutes from './routes/quotationRoutes.js';
import agentPurchasingRoutes from './routes/agentPurchasingRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import distributorOrderRoutes from './routes/distributorOrderRoutes.js';
import shipmentRoutes from './routes/shipmentRoutes.js';
import receiptRoutes from './routes/receiptRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import { apiLimiter } from './middleware/rateLimiters.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
const app = express();
if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(helmet()); app.use(cors({ origin: env.CLIENT_URL })); app.use(express.json({ limit: '10kb' }));
app.use('/api', apiLimiter);
if (env.NODE_ENV === 'development') app.use(morgan('dev'));
app.get('/api/v1/health', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    success: ready,
    data: { status: ready ? 'ok' : 'degraded', db: ready ? 'connected' : 'disconnected' },
  });
});
app.use('/api/v1/auth', authRoutes); app.use('/api/v1/shops', shopRoutes); app.use('/api/v1/users', userRoutes); app.use('/api/v1/medicines', medicineRoutes); app.use('/api/v1/inventory', inventoryRoutes); app.use('/api/v1/sales', saleRoutes); app.use('/api/v1/verifications', verificationRoutes); app.use('/api/v1/notifications', notificationRoutes); app.use('/api/v1/admin/jobs', adminJobRoutes); app.use('/api/v1/purchase-requests', purchaseRequestRoutes); app.use('/api/v1/quotations', quotationRoutes); app.use('/api/v1/agent', agentPurchasingRoutes); app.use('/api/v1/orders', orderRoutes); app.use('/api/v1/distributor', distributorOrderRoutes); app.use('/api/v1/shipments', shipmentRoutes); app.use('/api/v1/receipts', receiptRoutes); app.use('/api/v1/audit-logs', auditRoutes); app.use('/api/v1/reports', reportRoutes); app.use(notFound); app.use(errorHandler);
export default app;
