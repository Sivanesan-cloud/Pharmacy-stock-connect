import { Router } from 'express';
import * as controller from '../controllers/orderController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { confirmReceiptValidation, rejectReceiptValidation } from '../validators/orderValidators.js';

const router = Router();
router.use(protect, authorize(ROLES.OWNER, ROLES.SUPER_ADMIN));

router.post('/:id/confirm', confirmReceiptValidation, validate, controller.confirmReceipt);
router.post('/:id/reject', rejectReceiptValidation, validate, controller.rejectReceipt);

export default router;
