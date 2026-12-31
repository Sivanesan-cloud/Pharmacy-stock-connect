import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import * as auditApi from '../../services/auditService';
import * as shopsApi from '../../services/shopService';
import { AdminAlert, AdminButton, AdminField, AdminHeading, AdminPagination, AdminSelect, AdminTable, adminError } from '../admin/AdminUI';

const emptyFilters = { shopId: '', action: '', entityType: '', from: '', to: '' };

export default function AuditLogsPage() {
  const [shops, setShops] = useState([]);
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    shopsApi.listShops({ limit: 100 }).then((data) => { if (active) setShops(data.items || []); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await auditApi.listAuditLogs({ ...filters, shopId: filters.shopId || undefined, action: filters.action || undefined, entityType: filters.entityType || undefined, from: filters.from || undefined, to: filters.to || undefined, page, limit: 20 });
      setItems(data.items || []);
      setPages(data.pagination?.pages || 1);
      setTotal(data.pagination?.total || 0);
    } catch (requestError) {
      setError(adminError(requestError, 'Unable to load audit logs.'));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  const columns = [
    { key: 'time', label: 'Time', render: (log) => new Date(log.createdAt).toLocaleString() },
    { key: 'actor', label: 'Actor', render: (log) => <div><p className="font-semibold text-slate-900">{log.actorId?.name || log.actorRole || 'System'}</p><p className="mt-0.5 text-xs text-slate-500">{log.actorId?.email || log.actorRole || 'System'}</p></div> },
    { key: 'action', label: 'Action', render: (log) => <span className="rounded-md bg-teal-50 px-2 py-1 text-xs font-bold text-teal-800">{log.action}</span> },
    { key: 'entity', label: 'Entity', render: (log) => <div><p>{log.entityType}</p><p className="mt-0.5 text-xs text-slate-500">{log.entityId ? String(log.entityId).slice(-8) : 'No entity id'}</p></div> },
    { key: 'scope', label: 'Shop scope', render: (log) => log.shopId ? String(log.shopId).slice(-8) : 'Platform-wide' },
    { key: 'ip', label: 'IP address', render: (log) => log.ip || '—' },
  ];

  return (
    <div className="space-y-6">
      <AdminHeading eyebrow="Security & compliance" title="Audit logs" description="Review administrative and pharmacy activity, including platform events without a shop assignment." />
      <AdminAlert>{error}</AdminAlert>
      <form onSubmit={(event) => { event.preventDefault(); setPage(1); setFilters({ ...draft }); }} className="surface grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-6" aria-label="Audit log filters">
        <AdminSelect label="Shop" value={draft.shopId} onChange={(event) => setDraft({ ...draft, shopId: event.target.value })} className="sm:col-span-2 xl:col-span-2">
          <option value="">All shops and platform events</option>{shops.map((shop) => <option key={shop._id} value={shop._id}>{shop.shopName}</option>)}
        </AdminSelect>
        <AdminField label="Action" placeholder="e.g. SHOP_CREATED" value={draft.action} onChange={(event) => setDraft({ ...draft, action: event.target.value })} />
        <AdminField label="Entity type" placeholder="e.g. User" value={draft.entityType} onChange={(event) => setDraft({ ...draft, entityType: event.target.value })} />
        <AdminField label="From" type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
        <AdminField label="To" type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
        <div className="flex gap-2 sm:col-span-2 xl:col-span-6">
          <AdminButton type="submit">Apply filters</AdminButton>
          <AdminButton type="button" variant="secondary" disabled={loading} onClick={load}><RefreshCw aria-hidden="true" size={16} /> Refresh</AdminButton>
          <AdminButton type="button" variant="secondary" onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); }}>Clear</AdminButton>
        </div>
      </form>
      {error ? <AdminButton type="button" variant="secondary" onClick={load}>Retry loading audit logs</AdminButton> : <AdminTable columns={columns} rows={items} loading={loading} emptyMessage="No audit events match these filters." />}
      <AdminPagination page={page} pages={pages} total={total} disabled={loading} onPageChange={setPage} />
    </div>
  );
}
