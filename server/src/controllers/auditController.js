import * as auditService from '../services/auditService.js';
import asyncHandler from '../utils/asyncHandler.js';

export const list = asyncHandler(async (req, res) => {
  const data = await auditService.listAuditLogs(req.user, req.query);
  res.json({ success: true, data });
});
