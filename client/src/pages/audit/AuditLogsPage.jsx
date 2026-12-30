import { useCallback, useEffect, useState } from 'react';
import * as auditApi from '../../services/auditService';
import * as shopsApi from '../../services/shopService';

const fail = (e) => e.response?.data?.message || 'Unable to load audit logs';

export default function AuditLogsPage() {
  const [shops, setShops] = useState([]);
  const [shopId, setShopId] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    shopsApi.listShops().then((d) => setShops(d.items || [])).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await auditApi.listAuditLogs({
        shopId: shopId || undefined,
        action: action || undefined,
        page,
        limit: 20,
      });
      setItems(data.items || []);
      setPagination(data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (e) {
      setError(fail(e));
    } finally {
      setLoading(false);
    }
  }, [shopId, action, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <p className="text-sm font-semibold text-teal-700">Security & compliance</p>
        <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Audit logs</h1>
      </div>

      <div className="flex flex-wrap gap-3">
        <select className="rounded-lg border bg-white px-3 py-2 text-sm" value={shopId} onChange={(e) => { setShopId(e.target.value); setPage(1); }}>
          <option value="">All accessible shops</option>
          {shops.map((s) => <option key={s._id} value={s._id}>{s.shopName}</option>)}
        </select>
        <input
          className="rounded-lg border bg-white px-3 py-2 text-sm"
          placeholder="Filter by action (e.g. STOCK_ADJUSTED)"
          value={action}
          onChange={(e) => { setAction(e.target.value); setPage(1); }}
        />
      </div>

      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <div className="surface p-8 text-center text-sm text-slate-500">Loading audit logs…</div>
      ) : items.length ? (
        <div className="surface overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody>
              {items.map((log) => (
                <tr key={log._id} className="border-t border-slate-100">
                  <td className="px-4 py-3 text-xs text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3">{log.actorId?.name || log.actorRole}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{log.action}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{log.entityType}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{log.ip || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="surface p-10 text-center text-sm text-slate-500">No audit log entries found.</div>
      )}

      {pagination.pages > 1 && (
        <div className="flex items-center justify-between">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border bg-white px-3 py-1.5 text-sm font-semibold disabled:opacity-50">Previous</button>
          <span className="text-sm text-slate-600">Page {pagination.page} of {pagination.pages}</span>
          <button type="button" disabled={page >= pagination.pages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border bg-white px-3 py-1.5 text-sm font-semibold disabled:opacity-50">Next</button>
        </div>
      )}
    </div>
  );
}
