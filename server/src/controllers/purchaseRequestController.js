import * as service from '../services/purchaseRequestService.js';
import asyncHandler from '../utils/asyncHandler.js';

export const create = asyncHandler(async (req, res) => {
  const purchaseRequest = await service.createPurchaseRequest(req.user, req.body);
  res.status(201).json({ success: true, data: { purchaseRequest } });
});

export const listByShop = asyncHandler(async (req, res) => {
  const data = await service.listByShop(req.user, req.params.shopId, req.query);
  res.json({ success: true, data });
});

export const listForAgent = asyncHandler(async (req, res) => {
  const data = await service.listForAgent(req.user, req.query);
  res.json({ success: true, data });
});

export const getOne = asyncHandler(async (req, res) => {
  const purchaseRequest = await service.getRequestById(req.user, req.params.id);
  res.json({ success: true, data: { purchaseRequest } });
});

export const updateDraft = asyncHandler(async (req, res) => {
  const purchaseRequest = await service.updateDraft(req.user, req.params.id, req.body);
  res.json({ success: true, data: { purchaseRequest } });
});

export const approve = asyncHandler(async (req, res) => {
  const purchaseRequest = await service.approvePurchaseRequest(req.user, req.params.id, req.body);
  res.json({ success: true, data: { purchaseRequest } });
});

export const cancel = asyncHandler(async (req, res) => {
  const purchaseRequest = await service.cancelPurchaseRequest(req.user, req.params.id, req.body);
  res.json({ success: true, data: { purchaseRequest } });
});
