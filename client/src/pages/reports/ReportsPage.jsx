import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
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
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    shopsApi.listShops().then((d) => setShops(d.items || [])).catch(() => {});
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
      });
      setData(res);
    } catch (e) {
      setError(fail(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [reportType, shopId, from, to, groupBy]);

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
      });
    } catch (e) {
      setError(fail(e));
    }
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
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
      </div>

      <div className="surface flex flex-wrap items-end gap-3 p-4">
        <label className="text-xs font-semibold text-slate-600">
          Report
          <select className="mt-1 block rounded-lg border px-3 py-2 text-sm" value={reportType} onChange={(e) => setReportType(e.target.value)}>
            {REPORTS.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Shop
          <select className="mt-1 block rounded-lg border px-3 py-2 text-sm" value={shopId} onChange={(e) => setShopId(e.target.value)}>
            <option value="">All my shops</option>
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
                    <tbody>{(data.byPaymentMethod || []).map((r) => <tr key={r.paymentMethod} className="border-t"><td className="py-2 capitalize">{r.paymentMethod}</td><td>{r.invoiceCount}</td><td className="number text-right">{formatINR(r.grandTotalPaise)}</td></tr>)}</tbody>
                  </table>
                  <table className="w-full text-left text-sm">
                    <thead><tr><th>Employee</th><th>Invoices</th><th className="text-right">Total</th></tr></thead>
                    <tbody>{(data.byEmployee || []).map((r) => <tr key={r.employeeId} className="border-t"><td className="py-2">{r.employeeName}</td><td>{r.invoiceCount}</td><td className="number text-right">{formatINR(r.grandTotalPaise)}</td></tr>)}</tbody>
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
                  {(data.byRate || []).length ? data.byRate.map((r) => (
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
                  <tbody>{(data.topSelling || []).map((r) => <tr key={r.medicineId} className="border-t"><td className="py-2">{r.medicineName}</td><td>{r.quantitySold}</td><td className="number text-right">{formatINR(r.revenuePaise)}</td></tr>)}</tbody>
                </table>
              </section>
              <section className="surface p-5">
                <h2 className="mb-3 font-bold text-slate-900">Slow moving</h2>
                <table className="w-full text-left text-sm">
                  <thead><tr><th>Medicine</th><th>In stock</th><th className="text-right">Sold</th></tr></thead>
                  <tbody>{(data.slowMoving || []).map((r) => <tr key={r.medicineId} className="border-t"><td className="py-2">{r.medicineName}</td><td>{r.availableQuantity}</td><td className="text-right">{r.quantitySold}</td></tr>)}</tbody>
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
                <tbody>{(data.items || []).map((r, i) => <tr key={i} className="border-t"><td className="py-2">{r.transactionType}</td><td>{r.medicineName}</td><td>{r.batchNumber}</td><td>{r.quantityWrittenOff}</td><td className="number text-right">{formatINR(r.writeOffValuePaise)}</td></tr>)}</tbody>
              </table>
            </section>
          )}

          {reportType === 'verification-discrepancies' && (
            <div className="grid gap-6 md:grid-cols-2">
              <section className="surface p-5">
                <h2 className="mb-3 font-bold text-slate-900">By medicine</h2>
                <table className="w-full text-left text-sm">
                  <thead><tr><th>Medicine</th><th>Count</th><th>Net units</th><th className="text-right">Impact</th></tr></thead>
                  <tbody>{(data.byMedicine || []).map((r) => <tr key={r.medicineId} className="border-t"><td className="py-2">{r.medicineName}</td><td>{r.varianceCount}</td><td>{r.netVarianceUnits}</td><td className="number text-right">{formatINR(r.netVarianceValuePaise)}</td></tr>)}</tbody>
                </table>
              </section>
              <section className="surface p-5">
                <h2 className="mb-3 font-bold text-slate-900">By counter</h2>
                <table className="w-full text-left text-sm">
                  <thead><tr><th>User</th><th>Count</th><th>Net units</th><th className="text-right">Impact</th></tr></thead>
                  <tbody>{(data.byCounter || []).map((r) => <tr key={r.userId} className="border-t"><td className="py-2">{r.userName}</td><td>{r.varianceCount}</td><td>{r.netVarianceUnits}</td><td className="number text-right">{formatINR(r.netVarianceValuePaise)}</td></tr>)}</tbody>
                </table>
              </section>
            </div>
          )}

          {reportType === 'purchasing' && (
            <section className="surface p-5">
              <table className="w-full text-left text-sm">
                <thead><tr><th>Distributor</th><th>Orders</th><th>Ordered</th><th>Accepted</th><th>Rejected</th><th>Short</th><th>Avg delivery (h)</th></tr></thead>
                <tbody>{(data.distributors || []).map((r) => <tr key={r.distributorId} className="border-t"><td className="py-2">{r.distributorName}</td><td>{r.orderCount}</td><td>{r.orderedQuantity}</td><td>{r.acceptedQuantity}</td><td>{r.rejectedQuantity}</td><td>{r.shortQuantity}</td><td>{r.avgDeliveryHours ?? '—'}</td></tr>)}</tbody>
              </table>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
