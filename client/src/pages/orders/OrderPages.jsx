import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as shops from '../../services/shopService';
import * as ordersApi from '../../services/orderService';
import { useAuth } from '../../context/AuthContext';
import { formatINR, paiseToRupees, rupeesToPaise } from '../../utils/money';

const fail = (e) => e.response?.data?.message || 'Unable to complete the request';

const statusBadge = {
  placed: 'bg-slate-100 text-slate-700',
  dispatched: 'bg-teal-100 text-teal-800',
  partially_received: 'bg-amber-100 text-amber-800',
  received: 'bg-emerald-100 text-emerald-800',
  closed: 'bg-slate-200 text-slate-700',
  cancelled: 'bg-red-100 text-red-800',
  pending: 'bg-amber-100 text-amber-800',
  confirmed: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
};

export function OrdersListPage({ distributor = false }) {
  const { user } = useAuth();
  const [shopList, setShopList] = useState([]);
  const [shopId, setShopId] = useState('');
  const [status, setStatus] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (distributor) return;
    shops
      .listShops({ limit: 100 })
      .then((d) => {
        setShopList(d.items || []);
        if (d.items?.[0]) setShopId(d.items[0]._id);
      })
      .catch((e) => setError(fail(e)));
  }, [distributor]);

  const load = useCallback(async () => {
    if (!distributor && !shopId) { setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const data = distributor
        ? await ordersApi.listDistributorOrders({ status: status || undefined })
        : await ordersApi.listShopOrders(shopId, { status: status || undefined });
      setItems(data.items || []);
    } catch (e) {
      setError(fail(e));
    } finally {
      setLoading(false);
    }
  }, [distributor, shopId, status]);

  useEffect(() => {
    load();
  }, [load]);

  const prefix = distributor ? 'distributor' : user.role === 'super_admin' ? 'admin' : user.role;

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <p className="text-sm font-semibold text-teal-700">Fulfilment</p>
        <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Purchase orders</h1>
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        {!distributor && (
          <select className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" value={shopId} onChange={(e) => setShopId(e.target.value)}>
            {shopList.map((s) => (
              <option key={s._id} value={s._id}>{s.shopName}</option>
            ))}
          </select>
        )}
        <select className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['placed', 'dispatched', 'partially_received', 'received', 'closed', 'cancelled'].map((s) => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
      </div>

      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <div className="surface p-8 text-center text-sm text-slate-500">Loading orders…</div>
      ) : items.length ? (
        <div className="surface divide-y divide-slate-100 overflow-hidden">
          {items.map((o) => (
            <Link
              key={o._id}
              to={`/${prefix}/orders/${o._id}`}
              className="flex flex-wrap items-center justify-between gap-3 p-4 transition hover:bg-slate-50"
            >
              <div>
                <p className="font-semibold text-slate-900">{o.orderNumber}</p>
                <p className="text-xs text-slate-500">
                  {distributor ? o.shopId?.shopName : o.distributorId?.name || 'Distributor'} · {o.items?.length || 0} items
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold uppercase ${statusBadge[o.status] || ''}`}>
                {o.status.replace('_', ' ')}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="surface p-10 text-center text-sm text-slate-500">No purchase orders found.</div>
      )}
    </div>
  );
}

export function OrderDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const isDistributor = user.role === 'distributor';
  const isOwner = user.role === 'owner' || user.role === 'super_admin';

  const [order, setOrder] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [dispatchQty, setDispatchQty] = useState({});
  const [receiptModal, setReceiptModal] = useState(null);
  const [reason, setReason] = useState('');
  const [decisionNotes, setDecisionNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await ordersApi.getOrder(id);
      setOrder(data.order);
      setShipments(data.shipments || []);
      const initQty = {};
      for (const item of data.order.items || []) {
        initQty[item.medicineId] = Math.max(0, item.orderedQuantity - item.dispatchedQuantity);
      }
      setDispatchQty(initQty);

      if (!isDistributor) {
        const rec = await ordersApi.listOrderReceipts(id);
        setReceipts(rec.items || []);
      }
    } catch (e) {
      setError(fail(e));
    } finally {
      setLoading(false);
    }
  }, [id, isDistributor]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDispatch = async (e) => {
    e.preventDefault();
    setError('');
    const lines = Object.entries(dispatchQty)
      .map(([medicineId, qty]) => ({ medicineId, quantity: Number(qty) }))
      .filter((l) => l.quantity > 0);
    if (!lines.length) { setError('Enter at least one quantity to dispatch'); return; }
    try {
      await ordersApi.dispatchShipment(id, { lines });
      load();
    } catch (err) {
      setError(fail(err));
    }
  };

  const openReceiptForm = (shipment) => {
    const itemMap = new Map(order.items.map((i) => [String(i.medicineId), i]));
    setReceiptModal({
      shipmentId: shipment._id,
      idempotencyKey: crypto.randomUUID().replaceAll('-', ''),
      lines: shipment.lines.map((l) => {
        const oi = itemMap.get(String(l.medicineId));
        return {
          medicineId: l.medicineId,
          medicineName: oi?.medicineName || 'Medicine',
          shippedQty: l.quantity,
          batchNumber: '',
          expiryDate: '',
          receivedQuantity: l.quantity,
          acceptedQuantity: l.quantity,
          rejectedQuantity: 0,
          mrpRupees: String(paiseToRupees(oi?.unitPricePaise || 0) * 1.2 || 10),
          sellingRupees: String(paiseToRupees(oi?.unitPricePaise || 0) * 1.1 || 9),
          discrepancyReason: '',
        };
      }),
    });
  };

  const submitReceipt = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await ordersApi.recordReceipt(
        receiptModal.shipmentId,
        {
          lines: receiptModal.lines.map((l) => ({
            medicineId: l.medicineId,
            batchNumber: l.batchNumber,
            expiryDate: l.expiryDate,
            receivedQuantity: Number(l.receivedQuantity),
            acceptedQuantity: Number(l.acceptedQuantity),
            rejectedQuantity: Number(l.rejectedQuantity),
            mrpPaise: rupeesToPaise(l.mrpRupees),
            sellingPricePaise: rupeesToPaise(l.sellingRupees),
            ...(l.discrepancyReason ? { discrepancyReason: l.discrepancyReason } : {}),
          })),
        },
        receiptModal.idempotencyKey
      );
      setReceiptModal(null);
      load();
    } catch (err) {
      setError(fail(err));
    }
  };

  const handleConfirm = async (rId) => {
    setError('');
    try {
      await ordersApi.confirmReceipt(rId, { decisionNote: decisionNotes[rId] || undefined });
      load();
    } catch (e) {
      setError(fail(e));
    }
  };

  const handleReject = async (rId) => {
    setError('');
    try {
      await ordersApi.rejectReceipt(rId, decisionNotes[rId] || 'Rejected by owner');
      load();
    } catch (e) {
      setError(fail(e));
    }
  };

  const handleCancelOrClose = async (mode) => {
    if (!reason.trim()) { setError('Please provide a reason'); return; }
    setError('');
    try {
      if (mode === 'cancel') await ordersApi.cancelOrder(id, reason);
      else await ordersApi.closeOrder(id, reason);
      setReason('');
      load();
    } catch (e) {
      setError(fail(e));
    }
  };

  if (loading) return <div className="surface p-8 text-center text-sm text-slate-500">Loading order…</div>;
  if (!order) return <p className="text-red-600">{error || 'Order not found'}</p>;

  const canDispatch = isDistributor && ['placed', 'dispatched', 'partially_received'].includes(order.status);

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="page-title text-2xl font-bold text-slate-900">{order.orderNumber}</h1>
          <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${statusBadge[order.status] || ''}`}>
            {order.status.replace('_', ' ')}
          </span>
        </div>
      </div>

      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className="surface p-5">
        <h2 className="mb-3 font-bold text-slate-900">Order items</h2>
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className="py-2">Medicine</th>
              <th>Ordered</th>
              <th>Dispatched</th>
              <th>Accepted</th>
              <th>Unit price</th>
              {canDispatch && <th>Dispatch now</th>}
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => {
              const outstanding = Math.max(0, item.orderedQuantity - item.dispatchedQuantity);
              return (
                <tr key={item.medicineId} className="border-t border-slate-100">
                  <td className="py-2.5 font-medium">{item.medicineName} {item.strength}</td>
                  <td>{item.orderedQuantity}</td>
                  <td>{item.dispatchedQuantity}</td>
                  <td>{item.acceptedQuantity}</td>
                  <td>{formatINR(item.unitPricePaise)}</td>
                  {canDispatch && (
                    <td>
                      <input
                        type="number"
                        min="0"
                        max={outstanding}
                        className="w-24 rounded border px-2 py-1"
                        value={dispatchQty[item.medicineId] ?? 0}
                        onChange={(e) => setDispatchQty({ ...dispatchQty, [item.medicineId]: e.target.value })}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {canDispatch && (
          <button type="button" onClick={handleDispatch} className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">
            Dispatch shipment
          </button>
        )}
      </section>

      <section className="surface p-5">
        <h2 className="mb-3 font-bold text-slate-900">Shipments ({shipments.length})</h2>
        {shipments.length ? (
          <div className="space-y-3">
            {shipments.map((s) => (
              <div key={s._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                <div>
                  <p className="text-sm font-semibold">Dispatched {new Date(s.dispatchedAt).toLocaleString()}</p>
                  <p className="text-xs text-slate-500">{s.lines.length} line(s) · Status: {s.status.replace('_', ' ')}</p>
                </div>
                {!isDistributor && s.status === 'dispatched' && (
                  <button type="button" onClick={() => openReceiptForm(s)} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
                    Record receipt
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No shipments dispatched yet.</p>
        )}
      </section>

      {!isDistributor && (
        <section className="surface p-5">
          <h2 className="mb-3 font-bold text-slate-900">Goods receipts ({receipts.length})</h2>
          {receipts.length ? (
            <div className="space-y-4">
              {receipts.map((r) => (
                <div key={r._id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">Receipt · {new Date(r.createdAt).toLocaleString()}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold uppercase ${statusBadge[r.status] || ''}`}>{r.status}</span>
                  </div>
                  <table className="mt-3 w-full text-left text-xs">
                    <thead>
                      <tr>
                        <th>Batch</th>
                        <th>Expiry</th>
                        <th>Accepted</th>
                        <th>Rejected</th>
                        <th>Short</th>
                        <th>MRP</th>
                        <th>Selling</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.lines.map((l, idx) => (
                        <tr key={idx} className="border-t border-slate-100">
                          <td className="py-1.5 font-medium">{l.batchNumber}</td>
                          <td>{new Date(l.expiryDate).toLocaleDateString()}</td>
                          <td>{l.acceptedQuantity}</td>
                          <td>{l.rejectedQuantity}</td>
                          <td>{l.shortQuantity}</td>
                          <td>{formatINR(l.mrpPaise)}</td>
                          <td>{formatINR(l.sellingPricePaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {isOwner && r.status === 'pending' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <input
                        className="min-w-48 flex-1 rounded border px-2 py-1 text-sm"
                        placeholder="Decision note (required for rejection)"
                        value={decisionNotes[r._id] || ''}
                        onChange={(e) => setDecisionNotes({ ...decisionNotes, [r._id]: e.target.value })}
                      />
                      <button type="button" onClick={() => handleConfirm(r._id)} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white">
                        Confirm & add stock
                      </button>
                      <button type="button" onClick={() => handleReject(r._id)} className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white">
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No receipts recorded yet.</p>
          )}
        </section>
      )}

      {isOwner && ['placed', 'partially_received'].includes(order.status) && (
        <section className="surface p-5">
          <h2 className="mb-2 font-bold text-slate-900">{order.status === 'placed' ? 'Cancel order' : 'Close partially received order'}</h2>
          <div className="flex flex-wrap gap-2">
            <input
              className="min-w-64 flex-1 rounded-lg border px-3 py-2 text-sm"
              placeholder="Reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <button
              type="button"
              onClick={() => handleCancelOrClose(order.status === 'placed' ? 'cancel' : 'close')}
              className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white"
            >
              {order.status === 'placed' ? 'Cancel order' : 'Close order'}
            </button>
          </div>
        </section>
      )}

      {receiptModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <form onSubmit={submitReceipt} className="max-h-[90vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Record delivery receipt</h2>
            {receiptModal.lines.map((l, idx) => (
              <div key={idx} className="grid gap-2 rounded-lg border p-3 md:grid-cols-4">
                <div className="md:col-span-4 font-semibold">{l.medicineName} (Shipped: {l.shippedQty})</div>
                <label className="text-xs">Batch<input required className="mt-1 w-full rounded border p-1.5" value={l.batchNumber} onChange={(e) => {
                  const next = [...receiptModal.lines]; next[idx].batchNumber = e.target.value; setReceiptModal({ ...receiptModal, lines: next });
                }} /></label>
                <label className="text-xs">Expiry<input required type="date" className="mt-1 w-full rounded border p-1.5" value={l.expiryDate} onChange={(e) => {
                  const next = [...receiptModal.lines]; next[idx].expiryDate = e.target.value; setReceiptModal({ ...receiptModal, lines: next });
                }} /></label>
                <label className="text-xs">Received<input required type="number" min="0" max={l.shippedQty} className="mt-1 w-full rounded border p-1.5" value={l.receivedQuantity} onChange={(e) => {
                  const next = [...receiptModal.lines]; next[idx].receivedQuantity = Number(e.target.value); setReceiptModal({ ...receiptModal, lines: next });
                }} /></label>
                <label className="text-xs">Accepted<input required type="number" min="0" className="mt-1 w-full rounded border p-1.5" value={l.acceptedQuantity} onChange={(e) => {
                  const next = [...receiptModal.lines]; next[idx].acceptedQuantity = Number(e.target.value); setReceiptModal({ ...receiptModal, lines: next });
                }} /></label>
                <label className="text-xs">Rejected<input required type="number" min="0" className="mt-1 w-full rounded border p-1.5" value={l.rejectedQuantity} onChange={(e) => {
                  const next = [...receiptModal.lines]; next[idx].rejectedQuantity = Number(e.target.value); setReceiptModal({ ...receiptModal, lines: next });
                }} /></label>
                <label className="text-xs">MRP (₹)<input required type="number" step="0.01" min="0" className="mt-1 w-full rounded border p-1.5" value={l.mrpRupees} onChange={(e) => {
                  const next = [...receiptModal.lines]; next[idx].mrpRupees = e.target.value; setReceiptModal({ ...receiptModal, lines: next });
                }} /></label>
                <label className="text-xs">Selling (₹)<input required type="number" step="0.01" min="0" className="mt-1 w-full rounded border p-1.5" value={l.sellingRupees} onChange={(e) => {
                  const next = [...receiptModal.lines]; next[idx].sellingRupees = e.target.value; setReceiptModal({ ...receiptModal, lines: next });
                }} /></label>
                <label className="text-xs">Discrepancy reason<input className="mt-1 w-full rounded border p-1.5" value={l.discrepancyReason} onChange={(e) => {
                  const next = [...receiptModal.lines]; next[idx].discrepancyReason = e.target.value; setReceiptModal({ ...receiptModal, lines: next });
                }} /></label>
              </div>
            ))}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReceiptModal(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white">Submit receipt</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
