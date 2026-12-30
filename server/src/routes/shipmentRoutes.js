import { Router } from 'express';
import * as controller from '../controllers/orderController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { recordReceiptValidation } from '../validators/orderValidators.js';

const router = Router();
router.use(protect, authorize(ROLES.OWNER, ROLES.SUPER_ADMIN, ROLES.EMPLOYEE));

router.post('/:id/receipts', recordReceiptValidation, validate, controller.recordReceipt);

export default router;
