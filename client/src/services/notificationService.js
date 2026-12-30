import api from './api';

export const listNotifications = (params = {}) =>
  api.get('/notifications', { params }).then((r) => r.data.data);

export const getUnreadCount = () =>
  api.get('/notifications/unread-count').then((r) => r.data.data);

export const markRead = (id) =>
  api.patch(`/notifications/${id}/read`).then((r) => r.data.data);

export const markAllRead = (shopId) =>
  api.patch('/notifications/read-all', shopId ? { shopId } : {}).then((r) => r.data.data);
