import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { usersValidation } from '../validators/shopValidators.js';
import { ROLES } from '../utils/constants.js';
import * as controller from '../controllers/userController.js';
const router = Router();
router.get('/', protect, authorize(ROLES.SUPER_ADMIN), usersValidation, validate, controller.list);
export default router;
