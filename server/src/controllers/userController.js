import * as shopService from '../services/shopService.js';
import asyncHandler from '../utils/asyncHandler.js';
export const list = asyncHandler(async (req, res) => res.json({ success: true, data: await shopService.listSelectableUsers(req.query) }));
export const linkDistributor = asyncHandler(async (req, res) => res.json({ success: true, data: { user: await shopService.linkAgentDistributor(req.params.id, req.body.distributorId) } }));
