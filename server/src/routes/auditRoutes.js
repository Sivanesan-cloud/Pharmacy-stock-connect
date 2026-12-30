import { Router } from 'express';
import { query } from 'express-validator';
import * as controller from '../controllers/auditController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';

const oid = (v) => /^[a-f\d]{24}$/i.test(v);

const router = Router();
router.use(protect, authorize(ROLES.OWNER, ROLES.SUPER_ADMIN));

router.get(
  '/',
  [
    query('shopId').optional().custom(oid).withMessage('Invalid shop id'),
    query('action').optional().isString().trim(),
    query('entityType').optional().isString().trim(),
    query('from').optional().isISO8601(),
    query('to').optional().isISO8601(),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  ],
  validate,
  controller.list
);

export default router;
