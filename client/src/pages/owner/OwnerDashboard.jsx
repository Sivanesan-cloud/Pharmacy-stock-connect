import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Building2, ClipboardCheck, PackageSearch, ReceiptText, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import * as shopsApi from '../../services/shopService';
import * as salesApi from '../../services/saleService';
import * as inventoryApi from '../../services/inventoryService';
import * as verificationApi from '../../services/verificationService';
import * as purchasingApi from '../../services/purchasingService';
import { formatINR } from '../../utils/money';

const fail = (error) => error.response?.data?.message || 'Unable to load this shop overview.';
const todayInKolkata = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function MetricCard({ label, value, hint, icon: Icon, tone }) {
  return (
    <article className="surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-sm font-medium text-slate-500">{label}</p><p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{value}</p></div>
        <span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}><Icon aria-hidden="true" size={19} /></span>
      </div>
      {hint && <p className="mt-2 text-xs text-slate-500">{hint}</p>}
    </article>
  );
}

export default function OwnerDashboard() {
  const [shops, setShops] = useState([]);
  const [shopId, setShopId] = useState('');
  const [data, setData] = useState(null);
  const [shopsLoading, setShopsLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    shopsApi.listShops({ limit: 100 }).then((result) => {
      if (!active) return;
      const ownShops = result.items || [];
      setShops(ownShops);
      setShopId((current) => ownShops.some((shop) => shop._id === current) ? current : ownShops[0]?._id || '');
    }).catch((requestError) => {
      if (active) setError(fail(requestError));
    }).finally(() => { if (active) setShopsLoading(false); });
    return () => { active = false; };
  }, []);

  const load = useCallback(async () => {
    if (!shopId) { setData(null); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const [sales, lowStock, expiring, verification, draftRequests, quotedRequests] = await Promise.all([
        salesApi.daily(shopId, todayInKolkata()),
        inventoryApi.lowStock(shopId),
        inventoryApi.expiring(shopId, { days: 90 }),
        verificationApi.verificationStatus(shopId),
        purchasingApi.listShopRequests(shopId, { status: 'draft', limit: 100 }),
        purchasingApi.listShopRequests(shopId, { status: 'quoted', limit: 100 }),
      ]);
      setData({
        sales,
        lowStock: lowStock.items || [],
        expiring: expiring.items || [],
        verification,
        draftRequests: draftRequests.items || [],
        quotedRequests: quotedRequests.items || [],
      });
    } catch (requestError) {
      setError(fail(requestError));
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => { load(); }, [load]);

  const pendingApprovals = (data?.verification.pendingApprovalCount || 0) + (data?.draftRequests.length || 0) + (data?.quotedRequests.length || 0);
  const selectedShop = shops.find((shop) => shop._id === shopId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-700">Owner workspace</p>
          <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Shop overview</h1>
          <p className="mt-2 text-sm text-slate-600">Today’s sales, stock attention, and work waiting for your review.</p>
        </div>
        <label className="block min-w-56 text-sm font-semibold text-slate-700">
          Shop
          <select aria-label="Select shop" className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20" value={shopId} onChange={(event) => setShopId(event.target.value)} disabled={shopsLoading || !shops.length}>
            {!shops.length && <option value="">No shops available</option>}
            {shops.map((shop) => <option key={shop._id} value={shop._id}>{shop.shopName}</option>)}
          </select>
        </label>
      </div>

      {error && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert"><span>{error}</span><button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold"><RefreshCw aria-hidden="true" size={15} /> Retry</button></div>}

      {shopsLoading || loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Loading shop overview">
          {[0, 1, 2, 3].map((item) => <div key={item} className="surface h-32 animate-pulse bg-white/70" />)}
        </div>
      ) : !shops.length ? (
        <section className="surface p-10 text-center">
          <Building2 aria-hidden="true" size={28} className="mx-auto text-slate-400" />
          <h2 className="mt-3 font-bold text-slate-900">No shops are linked to your account</h2>
          <p className="mt-1 text-sm text-slate-600">Contact your Super Admin to get an owner shop assigned.</p>
        </section>
      ) : data && (
        <>
          <section aria-label="Shop summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Sales today" value={formatINR(data.sales.grandTotalPaise || 0)} hint={`${data.sales.invoiceCount || 0} invoices · ${data.sales.itemsSold || 0} items`} icon={ReceiptText} tone="bg-teal-50 text-teal-800" />
            <MetricCard label="Low-stock medicines" value={data.lowStock.length} hint="Items below their shop minimum" icon={PackageSearch} tone="bg-amber-50 text-amber-800" />
            <MetricCard label="Expired / expiring batches" value={data.expiring.length} hint="Expired or due within the next 90 days" icon={AlertTriangle} tone="bg-orange-50 text-orange-800" />
            <MetricCard label="Pending approvals" value={pendingApprovals} hint="Verifications, requests, and quotations" icon={ClipboardCheck} tone="bg-blue-50 text-blue-800" />
          </section>

          <section className="grid gap-5 xl:grid-cols-2">
            <article className="surface overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="font-bold text-slate-900">Low stock</h2><p className="mt-0.5 text-xs text-slate-500">{selectedShop?.shopName}</p></div><Link to="/owner/low-stock" className="inline-flex items-center gap-1 text-sm font-semibold text-teal-800 hover:underline">View all <ArrowRight aria-hidden="true" size={15} /></Link></div>
              {data.lowStock.length ? <ul className="divide-y divide-slate-100">{data.lowStock.slice(0, 5).map((item) => <li key={item.medicineId?._id || item.medicineId} className="flex items-center justify-between gap-3 px-5 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{item.medicineName || item.medicineId?.medicineName || 'Medicine'}</p><p className="text-xs text-slate-500">Minimum {item.minimumStock ?? '—'}</p></div><span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">{item.totalAvailable ?? item.availableQuantity ?? 0} left</span></li>)}</ul> : <p className="px-5 py-10 text-center text-sm text-slate-500">No medicines are below their minimum stock.</p>}
            </article>

            <article className="surface overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="font-bold text-slate-900">Expired / expiring batches</h2><p className="mt-0.5 text-xs text-slate-500">Expired or due within 90 days</p></div><Link to="/owner/expiring" className="inline-flex items-center gap-1 text-sm font-semibold text-teal-800 hover:underline">View all <ArrowRight aria-hidden="true" size={15} /></Link></div>
              {data.expiring.length ? <ul className="divide-y divide-slate-100">{data.expiring.slice(0, 5).map((batch) => <li key={batch._id} className="flex items-center justify-between gap-3 px-5 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{batch.medicineId?.medicineName || 'Medicine'} · {batch.batchNumber}</p><p className="text-xs text-slate-500">{batch.availableQuantity} units</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${batch.daysToExpiry < 0 ? 'bg-red-100 text-red-800' : 'bg-orange-100 text-orange-800'}`}>{batch.daysToExpiry < 0 ? 'Expired' : `In ${batch.daysToExpiry} days`}</span></li>)}</ul> : <p className="px-5 py-10 text-center text-sm text-slate-500">No batches expire within 90 days.</p>}
            </article>
          </section>

          <section className="surface p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-bold text-slate-900">Needs your review</h2><p className="mt-1 text-sm text-slate-600">Open the relevant area to approve, accept, or reject pending work.</p></div><span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-900">{pendingApprovals} pending</span></div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Link to="/owner/verifications" className="rounded-xl border border-slate-200 p-4 hover:border-teal-300 hover:bg-teal-50/40"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verification reviews</p><p className="mt-2 text-2xl font-bold text-slate-900">{data.verification.pendingApprovalCount || 0}</p></Link>
              <Link to="/owner/purchase-requests" className="rounded-xl border border-slate-200 p-4 hover:border-teal-300 hover:bg-teal-50/40"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Purchase requests</p><p className="mt-2 text-2xl font-bold text-slate-900">{data.draftRequests.length}</p></Link>
              <Link to="/owner/purchase-requests" className="rounded-xl border border-slate-200 p-4 hover:border-teal-300 hover:bg-teal-50/40"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Quotation decisions</p><p className="mt-2 text-2xl font-bold text-slate-900">{data.quotedRequests.length}</p></Link>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
