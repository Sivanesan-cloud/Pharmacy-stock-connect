import { Router } from 'express';
import * as prController from '../controllers/purchaseRequestController.js';
import * as qController from '../controllers/quotationController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import {
  idParam,
  listByShopValidation,
  createPurchaseRequestValidation,
  updateDraftValidation,
  approveRequestValidation,
  cancelRequestValidation,
  submitQuotationValidation,
} from '../validators/purchasingValidators.js';

const router = Router();
router.use(protect);

router.post('/', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN), createPurchaseRequestValidation, validate, prController.create);
router.get('/shop/:shopId', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN), listByShopValidation, validate, prController.listByShop);
router.get('/:id', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN, ROLES.AGENT), idParam, validate, prController.getOne);
router.patch('/:id', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN), updateDraftValidation, validate, prController.updateDraft);
router.post('/:id/approve', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN), approveRequestValidation, validate, prController.approve);
router.post('/:id/cancel', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN), cancelRequestValidation, validate, prController.cancel);
router.get('/:id/quotations', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN), idParam, validate, qController.listForRequest);
router.post('/:id/quotations', authorize(ROLES.AGENT), submitQuotationValidation, validate, qController.submit);

export default router;
