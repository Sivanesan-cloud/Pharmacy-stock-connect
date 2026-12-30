import api from './api';

export const createPurchaseRequest = (payload) =>
  api.post('/purchase-requests', payload).then((r) => r.data.data);

export const listShopRequests = (shopId, params = {}) =>
  api.get(`/purchase-requests/shop/${shopId}`, { params }).then((r) => r.data.data);

export const getPurchaseRequest = (id) =>
  api.get(`/purchase-requests/${id}`).then((r) => r.data.data);

export const updateDraft = (id, payload) =>
  api.patch(`/purchase-requests/${id}`, payload).then((r) => r.data.data);

export const approvePurchaseRequest = (id, payload = {}) =>
  api.post(`/purchase-requests/${id}/approve`, payload).then((r) => r.data.data);

export const cancelPurchaseRequest = (id, cancelReason) =>
  api.post(`/purchase-requests/${id}/cancel`, { cancelReason }).then((r) => r.data.data);

export const listRequestQuotations = (id) =>
  api.get(`/purchase-requests/${id}/quotations`).then((r) => r.data.data);

export const acceptQuotation = (id) =>
  api.post(`/quotations/${id}/accept`).then((r) => r.data.data);

export const rejectQuotation = (id) =>
  api.post(`/quotations/${id}/reject`).then((r) => r.data.data);

export const listAgentRequests = (params = {}) =>
  api.get('/agent/purchase-requests', { params }).then((r) => r.data.data);

export const submitQuotation = (requestId, payload) =>
  api.post(`/purchase-requests/${requestId}/quotations`, payload).then((r) => r.data.data);

export const listAgentQuotations = (params = {}) =>
  api.get('/agent/quotations', { params }).then((r) => r.data.data);
