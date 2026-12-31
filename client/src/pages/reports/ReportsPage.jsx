import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Printer } from 'lucide-react';
import * as shopsApi from '../../services/shopService';
import * as reportApi from '../../services/reportService';
import { formatINR, paiseToRupees } from '../../utils/money';

const fail = (e) => e.response?.data?.message || 'Unable to load report';

const REPORTS = [
  { id: 'sales', label: 'Sales' },
  { id: 'gst', label: 'GST summary' },
  { id: 'medicine-movement', label: 'Top & slow medicines' },
  { id: 'stock-valuation', label: 'Stock valuation' },
  { id: 'write-offs', label: 'Write-offs' },
  { id: 'verification-discrepancies', label: 'Verification discrepancies' },
  { id: 'purchasing', label: 'Purchasing & distributors' },
];

const defaultFrom = () => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
const defaultTo = () => new Date().toISOString().slice(0, 10);

export default function ReportsPage() {
  const [shops, setShops] = useState([]);
  const [shopId, setShopId] = useState('');
  const [reportType, setReportType] = useState('sales');
  const [groupBy, setGroupBy] = useState('day');
  const [tableSearch, setTableSearch] = useState('');
  const [page, setPage] = useState(1);
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const searchRows = (rows) => {
    const needle = tableSearch.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(needle)));
  };

  useEffect(() => {
    shopsApi.listShops({ limit: 100 }).then((d) => setShops(d.items || [])).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await reportApi.getReport(reportType, {
        shopId: shopId || undefined,
        from,
        to,
        groupBy: reportType === 'sales' ? groupBy : undefined,
        page: ['purchasing', 'write-offs'].includes(reportType) ? page : undefined,
      });
      setData(res);
    } catch (e) {
      setError(fail(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [reportType, shopId, from, to, groupBy, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCsv = async () => {
    try {
      await reportApi.downloadReportCsv(reportType, {
        shopId: shopId || undefined,
        from,
        to,
        groupBy: reportType === 'sales' ? groupBy : undefined,
        page: ['purchasing', 'write-offs'].includes(reportType) ? page : undefined,
      });
    } catch (e) {
      setError(fail(e));
    }
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div className="print:hidden flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-700">Analytics</p>
          <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Reports</h1>
        </div>
        <button
          type="button"
          onClick={handleCsv}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800"
        >
          <Download size={16} />
          Download CSV
        </button>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <Printer size={16} /> Print report
        </button>
      </div>

      <div className="surface print:hidden flex flex-wrap items-end gap-3 p-4">
        <label className="text-xs font-semibold text-slate-600">
          Search report rows
          <input type="search" className="mt-1 block min-h-10 rounded-lg border px-3 py-2 text-sm" placeholder="Medicine, employee, distributor…" value={tableSearch} onChange={(e) => setTableSearch(e.target.value)} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Report
          <select className="mt-1 block rounded-lg border px-3 py-2 text-sm" value={reportType} onChange={(e) => { setPage(1); setReportType(e.target.value); }}>
            {REPORTS.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Shop
          <select className="mt-1 block rounded-lg border px-3 py-2 text-sm" value={shopId} onChange={(e) => setShopId(e.target.value)}>
            <option value="">All shops</option>
            {shops.map((s) => (
              <option key={s._id} value={s._id}>{s.shopName}</option>
            ))}
          </select>
        </label>
        {reportType !== 'stock-valuation' && (
          <>
            <label className="text-xs font-semibold text-slate-600">
              From
              <input type="date" className="mt-1 block rounded-lg border px-3 py-2 text-sm" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              To
              <input type="date" className="mt-1 block rounded-lg border px-3 py-2 text-sm" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </>
        )}
        {reportType === 'sales' && (
          <label className="text-xs font-semibold text-slate-600">
            Group by
            <select className="mt-1 block rounded-lg border px-3 py-2 text-sm" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
              <option value="day">Day</option>
              <option value="week">Week</option>
              <option value="month">Month</option>
            </select>
          </label>
        )}
      </div>

      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <div className="surface p-10 text-center text-sm text-slate-500">Loading report…</div>
      ) : !data ? (
        <div className="surface p-10 text-center text-sm text-slate-500">No report data available.</div>
      ) : (
        <div className="space-y-6">
          {reportType === 'sales' && (
            <>
              <section className="surface p-5">
                <h2 className="mb-4 font-bold text-slate-900">Sales trend (₹)</h2>
                {data.byPeriod?.length ? (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.byPeriod.map((r) => ({ ...r, rupees: paiseToRupees(r.grandTotalPaise) }))}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="period" />
                        <YAxis />
                        <Tooltip />
                        <Bar dataKey="rupees" fill="#0f766e" name="Sales (₹)" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No sales in this range.</p>
                )}
              </section>
              <section className="surface p-5">
                <h2 className="mb-3 font-bold text-slate-900">By payment method & employee</h2>
                <div className="grid gap-6 md:grid-cols-2">
                  <table className="w-full text-left text-sm">
                    <thead><tr><th>Payment</th><th>Invoices</th><th className="text-right">Total</th></tr></thead>
                    <tbody>{searchRows(data.byPaymentMethod || []).map((r) => <tr key={r.paymentMethod} className="border-t"><td className="py-2 capitalize">{r.paymentMethod}</td><td>{r.invoiceCount}</td><td className="number text-right">{formatINR(r.grandTotalPaise)}</td></tr>)}</tbody>
                  </table>
                  <table className="w-full text-left text-sm">
                    <thead><tr><th>Employee</th><th>Invoices</th><th className="text-right">Total</th></tr></thead>
                    <tbody>{searchRows(data.byEmployee || []).map((r) => <tr key={r.employeeId} className="border-t"><td className="py-2">{r.employeeName}</td><td>{r.invoiceCount}</td><td className="number text-right">{formatINR(r.grandTotalPaise)}</td></tr>)}</tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {reportType === 'gst' && (
            <section className="surface p-5">
              <table className="w-full text-left text-sm">
                <thead><tr><th>Rate</th><th>Taxable</th><th>CGST</th><th>SGST</th><th>Total GST</th><th className="text-right">Invoice Total</th></tr></thead>
                <tbody>
                  {searchRows(data.byRate || []).length ? searchRows(data.byRate || []).map((r) => (
                    <tr key={r.gstRatePercent} className="border-t">
                      <td className="py-2">{r.gstRatePercent}%</td>
                      <td className="number">{formatINR(r.taxablePaise)}</td>
                      <td className="number">{formatINR(r.cgstPaise)}</td>
                      <td className="number">{formatINR(r.sgstPaise)}</td>
                      <td className="number">{formatINR(r.totalGstPaise)}</td>
                      <td className="number text-right">{formatINR(r.lineTotalPaise)}</td>
                    </tr>
                  )) : <tr><td colSpan="6" className="py-6 text-center text-slate-500">No GST records in range.</td></tr>}
                </tbody>
              </table>
            </section>
          )}

          {reportType === 'medicine-movement' && (
            <div className="grid gap-6 md:grid-cols-2">
              <section className="surface p-5">
                <h2 className="mb-3 font-bold text-slate-900">Top selling</h2>
                <table className="w-full text-left text-sm">
                  <thead><tr><th>Medicine</th><th>Sold</th><th className="text-right">Revenue</th></tr></thead>
                  <tbody>{searchRows(data.topSelling || []).map((r) => <tr key={r.medicineId} className="border-t"><td className="py-2">{r.medicineName}</td><td>{r.quantitySold}</td><td className="number text-right">{formatINR(r.revenuePaise)}</td></tr>)}</tbody>
                </table>
              </section>
              <section className="surface p-5">
                <h2 className="mb-3 font-bold text-slate-900">Slow moving</h2>
                <table className="w-full text-left text-sm">
                  <thead><tr><th>Medicine</th><th>In stock</th><th className="text-right">Sold</th></tr></thead>
                  <tbody>{searchRows(data.slowMoving || []).map((r) => <tr key={r.medicineId} className="border-t"><td className="py-2">{r.medicineName}</td><td>{r.availableQuantity}</td><td className="text-right">{r.quantitySold}</td></tr>)}</tbody>
                </table>
              </section>
            </div>
          )}

          {reportType === 'stock-valuation' && (
            <section className="surface grid gap-4 p-5 md:grid-cols-2">
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4">
                <h2 className="font-bold text-teal-900">Active (non-expired) stock</h2>
                <p className="mt-2 text-sm">Batches: {data.active?.batchCount} · Units: {data.active?.totalUnits}</p>
                <p className="mt-1 text-sm">Purchase value: <strong>{formatINR(data.active?.purchaseValuePaise || 0)}</strong></p>
                <p className="text-sm">Selling value: <strong>{formatINR(data.active?.sellingValuePaise || 0)}</strong></p>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
                <h2 className="font-bold text-red-900">Expired stock (apart)</h2>
                <p className="mt-2 text-sm">Batches: {data.expired?.batchCount} · Units: {data.expired?.totalUnits}</p>
                <p className="mt-1 text-sm">Purchase value: <strong>{formatINR(data.expired?.purchaseValuePaise || 0)}</strong></p>
                <p className="text-sm">Selling value: <strong>{formatINR(data.expired?.sellingValuePaise || 0)}</strong></p>
              </div>
            </section>
          )}

          {reportType === 'write-offs' && (
            <section className="surface p-5">
              <p className="mb-3 text-sm font-semibold">Total write-off value: {formatINR(data.totalValuePaise || 0)}</p>
              <table className="w-full text-left text-sm">
                <thead><tr><th>Type</th><th>Medicine</th><th>Batch</th><th>Qty</th><th className="text-right">Value</th></tr></thead>
                <tbody>{searchRows(data.items || []).length ? searchRows(data.items || []).map((r, i) => <tr key={r.transactionId || i} className="border-t"><td className="py-2">{r.transactionType}</td><td>{r.medicineName}</td><td>{r.batchNumber}</td><td>{r.quantityWrittenOff}</td><td className="number text-right">{formatINR(r.writeOffValuePaise)}</td></tr>) : <tr><td colSpan="5" className="py-6 text-center text-slate-500">No matching write-offs in this range.</td></tr>}</tbody>
              </table>
              <div className="print:hidden mt-4 flex items-center justify-between text-sm">
                <span>{data.pagination?.total || 0} write-offs</span>
                <div className="flex gap-2">
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-50" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>Previous</button>
                  <span className="px-2 py-1">Page {page} of {Math.max(1, data.pagination?.pages || 1)}</span>
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-50" disabled={page >= (data.pagination?.pages || 1) || loading} onClick={() => setPage((p) => p + 1)}>Next</button>
                </div>
              </div>
            </section>
          )}

          {reportType === 'verification-discrepancies' && (
            <div className="grid gap-6 md:grid-cols-2">
              <section className="surface p-5">
                <h2 className="mb-3 font-bold text-slate-900">By medicine</h2>
                <table className="w-full text-left text-sm">
                  <thead><tr><th>Medicine</th><th>Count</th><th>Net units</th><th className="text-right">Impact</th></tr></thead>
                  <tbody>{searchRows(data.byMedicine || []).map((r) => <tr key={r.medicineId} className="border-t"><td className="py-2">{r.medicineName}</td><td>{r.varianceCount}</td><td>{r.netVarianceUnits}</td><td className="number text-right">{formatINR(r.netVarianceValuePaise)}</td></tr>)}</tbody>
                </table>
              </section>
              <section className="surface p-5">
                <h2 className="mb-3 font-bold text-slate-900">By counter</h2>
                <table className="w-full text-left text-sm">
                  <thead><tr><th>User</th><th>Count</th><th>Net units</th><th className="text-right">Impact</th></tr></thead>
                  <tbody>{searchRows(data.byCounter || []).map((r) => <tr key={r.userId} className="border-t"><td className="py-2">{r.userName}</td><td>{r.varianceCount}</td><td>{r.netVarianceUnits}</td><td className="number text-right">{formatINR(r.netVarianceValuePaise)}</td></tr>)}</tbody>
                </table>
              </section>
            </div>
          )}

          {reportType === 'purchasing' && (
            <section className="surface p-5">
              <table className="w-full text-left text-sm">
                <thead><tr><th>Distributor</th><th>Orders</th><th>Ordered</th><th>Accepted</th><th>Rejected</th><th>Short</th><th>Avg delivery (h)</th></tr></thead>
                <tbody>{searchRows(data.distributors || []).map((r) => <tr key={r.distributorId} className="border-t"><td className="py-2">{r.distributorName}</td><td>{r.orderCount}</td><td>{r.orderedQuantity}</td><td>{r.acceptedQuantity}</td><td>{r.rejectedQuantity}</td><td>{r.shortQuantity}</td><td>{r.avgDeliveryHours ?? '—'}</td></tr>)}</tbody>
              </table>
            </section>
          )}
          {reportType === 'purchasing' && data.orders && (
            <div className="space-y-6">
            <section className="surface overflow-x-auto p-5">
              <h2 className="mb-3 font-bold text-slate-900">Distributor delivery performance</h2>
              <table className="w-full text-left text-sm">
                <thead><tr><th>Distributor</th><th>Orders</th><th>Delivered</th><th>On-time</th><th>Average hours</th></tr></thead>
                <tbody>{searchRows(data.distributors || []).length ? searchRows(data.distributors || []).map((r) => <tr key={r.distributorId} className="border-t"><td className="py-2">{r.distributorName}</td><td>{r.orderCount}</td><td>{r.deliveredOrderCount}</td><td>{r.onTimeDeliveryCount}</td><td>{r.avgDeliveryHours ?? '—'}</td></tr>) : <tr><td colSpan="5" className="py-6 text-center text-slate-500">No matching distributor deliveries in this range.</td></tr>}</tbody>
              </table>
            </section>
            <section className="surface overflow-x-auto p-5">
              <h2 className="mb-3 font-bold text-slate-900">Purchase history</h2>
              <table className="w-full text-left text-sm">
                <thead><tr><th>Order</th><th>Distributor</th><th>Status</th><th>Units ordered</th><th>Units accepted</th><th>Expected delivery</th><th>First confirmed receipt</th></tr></thead>
                <tbody>{searchRows(data.orders.items || []).length ? searchRows(data.orders.items || []).map((r) => <tr key={r.orderId} className="border-t"><td className="py-2">{r.orderNumber}</td><td>{r.distributorName}</td><td>{r.status}</td><td>{r.orderedQuantity}</td><td>{r.acceptedQuantity}</td><td>{r.expectedDeliveryDate ? new Date(r.expectedDeliveryDate).toLocaleDateString() : '—'}</td><td>{r.firstReceiptAt ? new Date(r.firstReceiptAt).toLocaleDateString() : '—'}</td></tr>) : <tr><td colSpan="7" className="py-6 text-center text-slate-500">No matching purchase history in this range.</td></tr>}</tbody>
              </table>
              <div className="print:hidden mt-4 flex items-center justify-between text-sm">
                <span>{data.orders.pagination?.total || 0} orders</span>
                <div className="flex gap-2">
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-50" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>Previous</button>
                  <span className="px-2 py-1">Page {page} of {Math.max(1, data.orders.pagination?.pages || 1)}</span>
                  <button type="button" className="rounded border px-3 py-1 disabled:opacity-50" disabled={page >= (data.orders.pagination?.pages || 1) || loading} onClick={() => setPage((p) => p + 1)}>Next</button>
                </div>
              </div>
            </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
