import { Router } from 'express';
import * as controller from '../controllers/reportController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { reportQueryValidation } from '../validators/reportValidators.js';

const router = Router();
router.use(protect, authorize(ROLES.OWNER, ROLES.SUPER_ADMIN));

router.get('/sales', reportQueryValidation, validate, controller.sales);
router.get('/gst', reportQueryValidation, validate, controller.gst);
router.get('/medicine-movement', reportQueryValidation, validate, controller.medicineMovement);
router.get('/stock-valuation', reportQueryValidation, validate, controller.stockValuation);
router.get('/write-offs', reportQueryValidation, validate, controller.writeOffs);
router.get('/verification-discrepancies', reportQueryValidation, validate, controller.verificationDiscrepancies);
router.get('/purchasing', reportQueryValidation, validate, controller.purchasing);

export default router;
