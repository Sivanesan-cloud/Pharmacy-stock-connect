import { useCallback, useEffect, useState } from 'react';
import { BookOpenText } from 'lucide-react';
import * as shopsApi from '../../services/shopService';
import * as inventoryApi from '../../services/inventoryService';

const fail = (error) => error.response?.data?.message || 'Unable to load the stock ledger.';
const transactionTypes = ['OPENING_STOCK', 'SALE', 'PURCHASE', 'RETURN', 'DAMAGE', 'EXPIRY', 'ADJUSTMENT'];

export default function LedgerPage() {
  const [shops, setShops] = useState([]);
  const [shopId, setShopId] = useState('');
  const [items, setItems] = useState([]);
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    shopsApi.listShops({ limit: 100 }).then((data) => {
      if (!active) return;
      const ownShops = data.items || [];
      setShops(ownShops);
      setShopId(ownShops[0]?._id || '');
    }).catch((requestError) => { if (active) setError(fail(requestError)); });
    return () => { active = false; };
  }, []);

  const load = useCallback(async () => {
    if (!shopId) { setItems([]); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const data = await inventoryApi.ledger(shopId, { type: type || undefined, from: from || undefined, to: to || undefined, page, limit: 20 });
      setItems(data.items || []);
      setPagination(data.pagination || { page, pages: 1, total: 0 });
    } catch (requestError) {
      setError(fail(requestError));
    } finally {
      setLoading(false);
    }
  }, [shopId, type, from, to, page]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <p className="text-sm font-semibold text-teal-700">Inventory history</p>
        <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Stock ledger</h1>
        <p className="mt-2 text-sm text-slate-600">Opening stock, sales, receipts, returns, and adjustments for your selected shop.</p>
      </div>
      <section className="surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Ledger filters">
        <label className="text-sm font-semibold text-slate-700">Shop<select className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={shopId} onChange={(event) => { setShopId(event.target.value); setPage(1); }}>{shops.map((shop) => <option key={shop._id} value={shop._id}>{shop.shopName}</option>)}</select></label>
        <label className="text-sm font-semibold text-slate-700">Transaction<select className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}><option value="">All transactions</option>{transactionTypes.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
        <label className="text-sm font-semibold text-slate-700">From<input type="date" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label>
        <label className="text-sm font-semibold text-slate-700">To<input type="date" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></label>
      </section>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error} <button type="button" onClick={load} className="ml-2 font-bold underline">Try again</button></div>}
      <section className="surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[55rem] text-left text-sm">
            <thead className="bg-slate-50"><tr><th className="px-4 py-3">Time</th><th className="px-4 py-3">Medicine</th><th className="px-4 py-3">Batch</th><th className="px-4 py-3">Type</th><th className="px-4 py-3 text-right">Change</th><th className="px-4 py-3 text-right">Before</th><th className="px-4 py-3 text-right">After</th><th className="px-4 py-3">Reason</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan="8" className="px-4 py-12 text-center text-slate-500" role="status">Loading stock movements…</td></tr> : items.length ? items.map((item) => <tr key={item._id} className="border-t border-slate-100"><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{new Date(item.createdAt).toLocaleString()}</td><td className="px-4 py-3 font-medium">{item.medicineId?.medicineName || '—'}</td><td className="px-4 py-3">{item.batchNumber}</td><td className="px-4 py-3 text-xs font-semibold">{item.transactionType.replaceAll('_', ' ')}</td><td className={`number px-4 py-3 text-right font-bold ${item.quantityChange < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{item.quantityChange > 0 ? '+' : ''}{item.quantityChange}</td><td className="number px-4 py-3 text-right">{item.previousStock}</td><td className="number px-4 py-3 text-right">{item.newStock}</td><td className="max-w-56 truncate px-4 py-3 text-slate-500" title={item.reason || ''}>{item.reason || '—'}</td></tr>) : <tr><td colSpan="8" className="px-4 py-14 text-center"><BookOpenText aria-hidden="true" size={25} className="mx-auto text-slate-300" /><p className="mt-2 text-sm text-slate-600">No stock movements match these filters.</p></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-slate-500">{pagination.total || 0} ledger entries</p>
        <div className="flex items-center gap-2"><button type="button" className="rounded-lg border bg-white px-3 py-2 font-semibold disabled:opacity-50" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span aria-live="polite">Page {page} of {Math.max(1, pagination.pages || 1)}</span><button type="button" className="rounded-lg border bg-white px-3 py-2 font-semibold disabled:opacity-50" disabled={loading || page >= (pagination.pages || 1)} onClick={() => setPage((value) => value + 1)}>Next</button></div>
      </div>
    </div>
  );
}
