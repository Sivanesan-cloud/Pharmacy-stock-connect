import { useCallback, useEffect, useState } from 'react';
import { ReceiptText, Search } from 'lucide-react';
import * as shopsApi from '../../services/shopService';
import * as salesApi from '../../services/saleService';
import { formatINR } from '../../utils/money';

const fail = (error) => error.response?.data?.message || 'Unable to load sales for this shop.';

export default function OwnerSalesPage() {
  const [shops, setShops] = useState([]);
  const [shopId, setShopId] = useState('');
  const [invoiceText, setInvoiceText] = useState('');
  const [invoice, setInvoice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0 });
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
      const data = await salesApi.listSales(shopId, { page, limit: 20, invoice: invoice || undefined, paymentMethod: paymentMethod || undefined, from: from || undefined, to: to ? `${to}T23:59:59.999` : undefined });
      setItems(data.items || []);
      setPagination(data.pagination || { page, limit: 20, total: 0 });
    } catch (requestError) {
      setError(fail(requestError));
    } finally {
      setLoading(false);
    }
  }, [shopId, page, invoice, paymentMethod, from, to]);

  useEffect(() => { load(); }, [load]);

  const columns = [
    { label: 'Invoice', render: (sale) => <div><p className="font-semibold text-slate-900">{sale.invoiceNumber}</p><p className="mt-0.5 text-xs text-slate-500">{new Date(sale.createdAt).toLocaleString()}</p></div> },
    { label: 'Payment', render: (sale) => <span className="capitalize">{sale.paymentMethod}</span> },
    { label: 'Items', render: (sale) => sale.items?.reduce((sum, item) => sum + (item.quantity || 0), 0) || 0 },
    { label: 'Total', className: 'text-right', render: (sale) => <span className="number font-bold text-slate-900">{formatINR(sale.grandTotalPaise)}</span> },
  ];

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-semibold text-teal-700">Invoice register</p><h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Sales</h1><p className="mt-2 text-sm text-slate-600">Review invoices and payment totals for your own shops.</p></div>
        <label className="block min-w-56 text-sm font-semibold text-slate-700">Shop<select aria-label="Select shop" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={shopId} onChange={(event) => { setShopId(event.target.value); setPage(1); }}>{shops.map((shop) => <option key={shop._id} value={shop._id}>{shop.shopName}</option>)}</select></label>
      </div>

      <form onSubmit={(event) => { event.preventDefault(); setPage(1); setInvoice(invoiceText.trim()); }} className="surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Sales filters">
        <label className="text-sm font-semibold text-slate-700 lg:col-span-2">Invoice search<span className="relative mt-1 block"><Search aria-hidden="true" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="search" value={invoiceText} onChange={(event) => setInvoiceText(event.target.value)} placeholder="Invoice number starts with…" className="min-h-10 w-full rounded-lg border border-slate-300 px-3 pl-9 text-sm font-normal" /></span></label>
        <label className="text-sm font-semibold text-slate-700">Payment<select className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={paymentMethod} onChange={(event) => { setPaymentMethod(event.target.value); setPage(1); }}><option value="">All methods</option>{['cash', 'upi', 'card', 'other'].map((method) => <option key={method} value={method}>{method.replace('_', ' ')}</option>)}</select></label>
        <label className="text-sm font-semibold text-slate-700">From<input type="date" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label>
        <label className="text-sm font-semibold text-slate-700">To<input type="date" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></label>
      </form>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error} <button type="button" onClick={load} className="ml-2 font-bold underline">Try again</button></div>}
      <section className="surface overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full min-w-[48rem] text-left text-sm"><thead className="bg-slate-50"><tr>{columns.map((column) => <th key={column.label} className={`px-4 py-3 ${column.className || ''}`}>{column.label}</th>)}</tr></thead><tbody>{loading ? <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-slate-500" role="status">Loading sales…</td></tr> : items.length ? items.map((sale) => <tr key={sale._id} className="border-t border-slate-100">{columns.map((column) => <td key={column.label} className={`px-4 py-3.5 ${column.className || ''}`}>{column.render(sale)}</td>)}</tr>) : <tr><td colSpan={columns.length} className="px-4 py-14 text-center"><ReceiptText aria-hidden="true" size={25} className="mx-auto text-slate-300" /><p className="mt-2 text-sm text-slate-600">No invoices match these filters.</p></td></tr>}</tbody></table></div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><p className="text-slate-500">{pagination.total} invoices</p><div className="flex items-center gap-2"><button type="button" className="rounded-lg border bg-white px-3 py-2 font-semibold disabled:opacity-50" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span aria-live="polite">Page {page} of {Math.max(1, Math.ceil((pagination.total || 0) / (pagination.limit || 20)))}</span><button type="button" className="rounded-lg border bg-white px-3 py-2 font-semibold disabled:opacity-50" disabled={loading || page >= Math.ceil((pagination.total || 0) / (pagination.limit || 20))} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
    </div>
  );
}
