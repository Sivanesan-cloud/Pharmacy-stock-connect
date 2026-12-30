import { Router } from 'express';
import * as controller from '../controllers/quotationController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { idParam } from '../validators/purchasingValidators.js';

const router = Router();
router.use(protect, authorize(ROLES.OWNER, ROLES.SUPER_ADMIN));

router.post('/:id/accept', idParam, validate, controller.accept);
router.post('/:id/reject', idParam, validate, controller.reject);

export default router;
