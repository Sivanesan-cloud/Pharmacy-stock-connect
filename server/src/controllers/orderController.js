import * as service from '../services/orderService.js';
import asyncHandler from '../utils/asyncHandler.js';

export const listShopOrders = asyncHandler(async (req, res) => {
  const data = await service.listShopOrders(req.user, req.params.shopId, req.query);
  res.json({ success: true, data });
});

export const listDistributorOrders = asyncHandler(async (req, res) => {
  const data = await service.listDistributorOrders(req.user, req.query);
  res.json({ success: true, data });
});

export const getOrder = asyncHandler(async (req, res) => {
  const data = await service.getOrderById(req.user, req.params.id);
  res.json({ success: true, data });
});

export const dispatch = asyncHandler(async (req, res) => {
  const shipment = await service.dispatchShipment(req.user, req.params.id, req.body);
  res.status(201).json({ success: true, data: { shipment } });
});

export const recordReceipt = asyncHandler(async (req, res) => {
  const { receipt, replayed } = await service.recordReceipt(
    req.user,
    req.params.id,
    req.body,
    req.get('Idempotency-Key')
  );
  res.status(replayed ? 200 : 201).json({ success: true, data: { receipt, replayed } });
});

export const listReceipts = asyncHandler(async (req, res) => {
  const items = await service.listOrderReceipts(req.user, req.params.id);
  res.json({ success: true, data: { items } });
});

export const confirmReceipt = asyncHandler(async (req, res) => {
  const receipt = await service.confirmReceipt(req.user, req.params.id, req.body);
  res.json({ success: true, data: { receipt } });
});

export const rejectReceipt = asyncHandler(async (req, res) => {
  const receipt = await service.rejectReceipt(req.user, req.params.id, req.body);
  res.json({ success: true, data: { receipt } });
});

export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await service.cancelOrder(req.user, req.params.id, req.body);
  res.json({ success: true, data: { order } });
});

export const closeOrder = asyncHandler(async (req, res) => {
  const order = await service.closeOrder(req.user, req.params.id, req.body);
  res.json({ success: true, data: { order } });
});
