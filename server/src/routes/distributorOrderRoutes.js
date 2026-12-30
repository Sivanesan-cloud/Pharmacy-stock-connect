import { Router } from 'express';
import * as controller from '../controllers/orderController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { listOrdersValidation } from '../validators/orderValidators.js';

const router = Router();
router.use(protect, authorize(ROLES.DISTRIBUTOR));

router.get('/orders', listOrdersValidation, validate, controller.listDistributorOrders);

export default router;
