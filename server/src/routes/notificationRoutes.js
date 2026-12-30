import { Router } from 'express';
import * as controller from '../controllers/notificationController.js';
import { protect } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import {
  listNotificationsValidation,
  markReadValidation,
  markAllReadValidation,
} from '../validators/notificationValidators.js';

const router = Router();
router.use(protect);

router.get('/', listNotificationsValidation, validate, controller.list);
router.get('/unread-count', controller.unreadCount);
router.patch('/read-all', markAllReadValidation, validate, controller.markAllRead);
router.patch('/:id/read', markReadValidation, validate, controller.markRead);

export default router;
