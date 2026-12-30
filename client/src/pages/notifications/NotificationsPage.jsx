import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import * as notificationApi from '../../services/notificationService';
import { useSocket, useSocketEvent } from '../../context/SocketContext';

const TYPES = [
  'LOW_STOCK',
  'LOW_STOCK_RESOLVED',
  'EXPIRY_SOON',
  'EXPIRED',
  'VERIFICATION_DUE',
  'VERIFICATION_PENDING_APPROVAL',
  'VERIFICATION_APPROVED',
  'VERIFICATION_REJECTED',
];

const severityBadge = {
  info: 'bg-slate-100 text-slate-700',
  warning: 'bg-amber-100 text-amber-800',
  critical: 'bg-red-100 text-red-800',
};

export default function NotificationsPage() {
  const { markNotificationRead, markAllNotificationsRead } = useSocket();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await notificationApi.listNotifications({
        unreadOnly: unreadOnly || undefined,
        type: type || undefined,
        page,
        limit: 20,
      });
      setItems(data.items || []);
      setPagination(data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load notifications');
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, type, page]);

  useEffect(() => {
    load();
  }, [load]);

  useSocketEvent('notification:new', () => {
    load();
  });

  const handleMarkRead = async (id) => {
    try {
      const updated = await markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n._id === id ? updated : n)));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark notification as read');
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark all notifications as read');
    }
  };

  return (
    <div className="max-w-4xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-700">Alerts & updates</p>
          <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Notifications</h1>
        </div>
        <button
          type="button"
          onClick={handleMarkAll}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:border-teal-700 hover:text-teal-800"
        >
          <CheckCheck size={16} />
          Mark all read
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => { setUnreadOnly(false); setPage(1); }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${!unreadOnly ? 'bg-teal-700 text-white' : 'text-slate-600'}`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => { setUnreadOnly(true); setPage(1); }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${unreadOnly ? 'bg-teal-700 text-white' : 'text-slate-600'}`}
          >
            Unread
          </button>
        </div>

        <select
          aria-label="Filter by notification type"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          value={type}
          onChange={(e) => { setType(e.target.value); setPage(1); }}
        >
          <option value="">All types</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {t.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {loading ? (
        <div className="surface p-8 text-center text-sm text-slate-500">Loading notifications…</div>
      ) : items.length ? (
        <div className="surface divide-y divide-slate-100 overflow-hidden">
          {items.map((n) => (
            <div
              key={n._id}
              className={`flex flex-wrap items-start justify-between gap-3 p-4 ${n.readAt ? 'opacity-75' : 'bg-teal-50/30'}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${severityBadge[n.severity] || severityBadge.info}`}>
                    {n.severity}
                  </span>
                  <span className="text-xs font-medium text-slate-500">{n.type.replaceAll('_', ' ')}</span>
                  <span className="text-xs text-slate-400">· {new Date(n.createdAt).toLocaleString()}</span>
                </div>
                <h2 className="mt-1 font-semibold text-slate-900">{n.title}</h2>
                <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
              </div>
              {!n.readAt && (
                <button
                  type="button"
                  onClick={() => handleMarkRead(n._id)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-700 hover:text-teal-800"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="surface p-12 text-center">
          <Bell aria-hidden="true" className="mx-auto text-slate-300" size={30} />
          <p className="mt-3 font-semibold text-slate-700">No notifications found</p>
          <p className="mt-1 text-sm text-slate-500">Alerts for low stock, expiry, and verifications will appear here.</p>
        </div>
      )}

      {pagination.pages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-sm text-slate-600">
            Page {pagination.page} of {pagination.pages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.pages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
