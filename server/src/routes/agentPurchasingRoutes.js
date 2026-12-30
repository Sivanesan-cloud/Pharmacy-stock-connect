import { Router } from 'express';
import * as prController from '../controllers/purchaseRequestController.js';
import * as qController from '../controllers/quotationController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { listAgentValidation, listAgentQuotationsValidation } from '../validators/purchasingValidators.js';

const router = Router();
router.use(protect, authorize(ROLES.AGENT));

router.get('/purchase-requests', listAgentValidation, validate, prController.listForAgent);
router.get('/quotations', listAgentQuotationsValidation, validate, qController.listForAgent);

export default router;
