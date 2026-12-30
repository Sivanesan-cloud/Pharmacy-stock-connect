import * as service from '../services/quotationService.js';
import asyncHandler from '../utils/asyncHandler.js';

export const submit = asyncHandler(async (req, res) => {
  const quotation = await service.submitQuotation(req.user, req.params.id, req.body);
  res.status(201).json({ success: true, data: { quotation } });
});

export const listForRequest = asyncHandler(async (req, res) => {
  const items = await service.listQuotationsForRequest(req.user, req.params.id);
  res.json({ success: true, data: { items } });
});

export const listForAgent = asyncHandler(async (req, res) => {
  const data = await service.listAgentQuotations(req.user, req.query);
  res.json({ success: true, data });
});

export const accept = asyncHandler(async (req, res) => {
  const data = await service.acceptQuotation(req.user, req.params.id);
  res.json({ success: true, data });
});

export const reject = asyncHandler(async (req, res) => {
  const quotation = await service.rejectQuotation(req.user, req.params.id);
  res.json({ success: true, data: { quotation } });
});
