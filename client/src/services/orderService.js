import api from './api';

export const listShopOrders = (shopId, params = {}) =>
  api.get(`/orders/shop/${shopId}`, { params }).then((r) => r.data.data);

export const listDistributorOrders = (params = {}) =>
  api.get('/distributor/orders', { params }).then((r) => r.data.data);

export const getOrder = (id) =>
  api.get(`/orders/${id}`).then((r) => r.data.data);

export const dispatchShipment = (orderId, payload) =>
  api.post(`/orders/${orderId}/shipments`, payload).then((r) => r.data.data);

export const recordReceipt = (shipmentId, payload, idempotencyKey) =>
  api
    .post(`/shipments/${shipmentId}/receipts`, payload, {
      headers: { 'Idempotency-Key': idempotencyKey },
    })
    .then((r) => r.data.data);

export const listOrderReceipts = (orderId) =>
  api.get(`/orders/${orderId}/receipts`).then((r) => r.data.data);

export const confirmReceipt = (receiptId, payload = {}) =>
  api.post(`/receipts/${receiptId}/confirm`, payload).then((r) => r.data.data);

export const rejectReceipt = (receiptId, decisionNote) =>
  api.post(`/receipts/${receiptId}/reject`, { decisionNote }).then((r) => r.data.data);

export const cancelOrder = (orderId, cancelReason) =>
  api.post(`/orders/${orderId}/cancel`, { cancelReason }).then((r) => r.data.data);

export const closeOrder = (orderId, closeReason) =>
  api.post(`/orders/${orderId}/close`, { closeReason }).then((r) => r.data.data);
