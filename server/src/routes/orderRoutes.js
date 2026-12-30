import { Router } from 'express';
import * as controller from '../controllers/orderController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import {
  idParam,
  listShopOrdersValidation,
  dispatchValidation,
  cancelOrderValidation,
  closeOrderValidation,
} from '../validators/orderValidators.js';

const router = Router();
router.use(protect);

router.get(
  '/shop/:shopId',
  authorize(ROLES.OWNER, ROLES.SUPER_ADMIN, ROLES.EMPLOYEE),
  listShopOrdersValidation,
  validate,
  controller.listShopOrders
);

router.get(
  '/:id',
  authorize(ROLES.OWNER, ROLES.SUPER_ADMIN, ROLES.EMPLOYEE, ROLES.DISTRIBUTOR),
  idParam,
  validate,
  controller.getOrder
);

router.post('/:id/shipments', authorize(ROLES.DISTRIBUTOR), dispatchValidation, validate, controller.dispatch);

router.get(
  '/:id/receipts',
  authorize(ROLES.OWNER, ROLES.SUPER_ADMIN, ROLES.EMPLOYEE),
  idParam,
  validate,
  controller.listReceipts
);

router.post('/:id/cancel', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN), cancelOrderValidation, validate, controller.cancelOrder);
router.post('/:id/close', authorize(ROLES.OWNER, ROLES.SUPER_ADMIN), closeOrderValidation, validate, controller.closeOrder);

export default router;
