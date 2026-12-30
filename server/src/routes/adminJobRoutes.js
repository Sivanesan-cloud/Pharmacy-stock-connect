import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { ROLES } from '../utils/constants.js';
import { env } from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { runExpiryJob, runVerificationDueJob } from '../jobs/index.js';

const router = Router();
router.use(protect, authorize(ROLES.SUPER_ADMIN));

router.post(
  '/:name/run',
  asyncHandler(async (req, res) => {
    if (env.NODE_ENV === 'production' && !env.ALLOW_MANUAL_JOBS) {
      throw new ApiError(403, 'Manual job triggering is disabled in production');
    }

    const { name } = req.params;
    const tickId = req.body?.tickId || `manual:${Date.now()}`;

    if (name === 'expiry') {
      const result = await runExpiryJob(tickId);
      return res.json({ success: true, data: result });
    }
    if (name === 'verification-due') {
      const result = await runVerificationDueJob(tickId);
      return res.json({ success: true, data: result });
    }
    throw new ApiError(400, 'Unknown job name');
  })
);

export default router;
