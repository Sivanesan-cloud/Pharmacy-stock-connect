import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as shops from '../../services/shopService';
import * as medicinesApi from '../../services/medicineService';
import * as purchasing from '../../services/purchasingService';
import { formatINR } from '../../utils/money';

const fail = (e) => e.response?.data?.message || 'Unable to complete the request';

const statusBadge = {
  draft: 'bg-slate-100 text-slate-700',
  approved: 'bg-teal-100 text-teal-800',
  quoted: 'bg-amber-100 text-amber-800',
  accepted: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-800',
  submitted: 'bg-teal-100 text-teal-800',
  rejected: 'bg-red-100 text-red-800',
  superseded: 'bg-slate-100 text-slate-500',
  expired: 'bg-amber-100 text-amber-800',
};

export function PurchaseRequestsPage() {
  const navigate = useNavigate();
  const [shopList, setShopList] = useState([]);
  const [shopId, setShopId] = useState('');
  const [status, setStatus] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [medicines, setMedicines] = useState([]);
  const [medId, setMedId] = useState('');
  const [qty, setQty] = useState(10);

  useEffect(() => {
    shops.listShops({ limit: 100 }).then((d) => {
      setShopList(d.items || []);
      if (d.items?.[0]) setShopId(d.items[0]._id);
    }).catch((e) => setError(fail(e)));
  }, []);

  const load = useCallback(async () => {
    if (!shopId) { setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const data = await purchasing.listShopRequests(shopId, { status: status || undefined });
      setItems(data.items || []);
    } catch (e) {
      setError(fail(e));
    } finally {
      setLoading(false);
    }
  }, [shopId, status]);

  useEffect(() => {
    load();
  }, [load]);

  const createFromLowStock = async () => {
    setError('');
    try {
      const data = await purchasing.createPurchaseRequest({ shopId, fromLowStock: true });
      navigate(`/owner/purchase-requests/${data.purchaseRequest._id}`);
    } catch (e) {
      setError(fail(e));
    }
  };

  const openManual = async () => {
    try {
      const data = await medicinesApi.listMedicines({ isActive: true, limit: 100 });
      setMedicines(data.items || []);
      setMedId(data.items?.[0]?._id || '');
      setManualOpen(true);
    } catch (e) {
      setError(fail(e));
    }
  };

  const createManual = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const data = await purchasing.createPurchaseRequest({
        shopId,
        items: [{ medicineId: medId, requestedQuantity: Number(qty) }],
      });
      setManualOpen(false);
      navigate(`/owner/purchase-requests/${data.purchaseRequest._id}`);
    } catch (err) {
      setError(fail(err));
    }
  };

  return (
    <div className="max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-700">Procurement</p>
          <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Purchase requests</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!shopId}
            onClick={createFromLowStock}
            className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            Create from low stock
          </button>
          <button
            type="button"
            disabled={!shopId}
            onClick={openManual}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-teal-700"
          >
            New manual request
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <select className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" value={shopId} onChange={(e) => setShopId(e.target.value)}>
          {shopList.map((s) => (
            <option key={s._id} value={s._id}>{s.shopName}</option>
          ))}
        </select>
        <select className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['draft', 'approved', 'quoted', 'accepted', 'cancelled'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <div className="surface p-8 text-center text-sm text-slate-500">Loading purchase requests…</div>
      ) : items.length ? (
        <div className="surface divide-y divide-slate-100 overflow-hidden">
          {items.map((pr) => (
            <Link
              key={pr._id}
              to={`/owner/purchase-requests/${pr._id}`}
              className="flex flex-wrap items-center justify-between gap-3 p-4 transition hover:bg-slate-50"
            >
              <div>
                <p className="font-semibold text-slate-900">{pr.requestNumber}</p>
                <p className="text-xs text-slate-500">{pr.items?.length || 0} items · {new Date(pr.createdAt).toLocaleDateString()}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold uppercase ${statusBadge[pr.status] || statusBadge.draft}`}>
                {pr.status}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="surface p-10 text-center text-sm text-slate-500">No purchase requests found for this shop.</div>
      )}

      {manualOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <form className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl" onSubmit={createManual}>
            <h2 className="text-lg font-bold text-slate-900">New purchase request</h2>
            <label className="block text-sm font-medium">
              Medicine
              <select className="mt-1 w-full rounded-lg border p-2" required value={medId} onChange={(e) => setMedId(e.target.value)}>
                {medicines.map((m) => (
                  <option key={m._id} value={m._id}>{m.medicineName} {m.strength}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              Requested quantity
              <input className="mt-1 w-full rounded-lg border p-2" type="number" min="1" required value={qty} onChange={(e) => setQty(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setManualOpen(false)}>Cancel</button>
              <button type="submit" className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white">Create draft</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function PurchaseRequestDetailPage() {
  const { id } = useParams();
  const [pr, setPr] = useState(null);
  const [agents, setAgents] = useState([]);
  const [selectedAgents, setSelectedAgents] = useState([]);
  const [quotations, setQuotations] = useState([]);
  const [cancelReason, setCancelReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { purchaseRequest } = await purchasing.getPurchaseRequest(id);
      setPr(purchaseRequest);
      setSelectedAgents((purchaseRequest.agentIds || []).map(String));
      const [agentData, quoteData] = await Promise.all([
        shops.listAgents(purchaseRequest.shopId),
        purchasing.listRequestQuotations(id),
      ]);
      setAgents(agentData.agents || []);
      setQuotations(quoteData.items || []);
    } catch (e) {
      setError(fail(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleAgent = (agentId) => {
    setSelectedAgents((prev) =>
      prev.includes(agentId) ? prev.filter((x) => x !== agentId) : [...prev, agentId]
    );
  };

  const updateItemQty = (medId, val) => {
    setPr((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        String(item.medicineId) === String(medId)
          ? { ...item, requestedQuantity: Math.max(1, Number(val) || 1) }
          : item
      ),
    }));
  };

  const saveDraft = async () => {
    setError('');
    try {
      const { purchaseRequest } = await purchasing.updateDraft(id, {
        items: pr.items.map((i) => ({ medicineId: i.medicineId, requestedQuantity: i.requestedQuantity })),
        agentIds: selectedAgents,
      });
      setPr(purchaseRequest);
    } catch (e) {
      setError(fail(e));
    }
  };

  const approve = async () => {
    setError('');
    try {
      await purchasing.approvePurchaseRequest(id, { agentIds: selectedAgents });
      load();
    } catch (e) {
      setError(fail(e));
    }
  };

  const cancel = async () => {
    if (!cancelReason.trim()) { setError('Please provide a cancel reason'); return; }
    setError('');
    try {
      await purchasing.cancelPurchaseRequest(id, cancelReason);
      load();
    } catch (e) {
      setError(fail(e));
    }
  };

  const handleAccept = async (qId) => {
    if (!window.confirm('Accept this quotation? All other submitted quotations will be rejected.')) return;
    setError('');
    try {
      await purchasing.acceptQuotation(qId);
      load();
    } catch (e) {
      setError(fail(e));
    }
  };

  const handleReject = async (qId) => {
    setError('');
    try {
      await purchasing.rejectQuotation(qId);
      load();
    } catch (e) {
      setError(fail(e));
    }
  };

  if (loading) return <div className="surface p-8 text-center text-sm text-slate-500">Loading request…</div>;
  if (!pr) return <p className="text-red-600">{error || 'Request not found'}</p>;

  const isDraft = pr.status === 'draft';
  const canCancel = ['draft', 'approved', 'quoted'].includes(pr.status);

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="page-title text-2xl font-bold text-slate-900">{pr.requestNumber}</h1>
          <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${statusBadge[pr.status] || ''}`}>
            {pr.status}
          </span>
        </div>
        {isDraft && (
          <div className="flex gap-2">
            <button type="button" onClick={saveDraft} className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold">Save draft</button>
            <button type="button" onClick={approve} className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white">Approve & send</button>
          </div>
        )}
      </div>

      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className="surface p-5">
        <h2 className="mb-3 font-bold text-slate-900">Requested items</h2>
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className="py-2">Medicine</th>
              <th>Suggested</th>
              <th>Requested</th>
            </tr>
          </thead>
          <tbody>
            {pr.items.map((item) => (
              <tr key={item.medicineId} className="border-t border-slate-100">
                <td className="py-2.5 font-medium">{item.medicineName} {item.strength}</td>
                <td>{item.suggestedQuantity ?? '—'}</td>
                <td>
                  {isDraft ? (
                    <input
                      type="number"
                      min="1"
                      className="w-24 rounded border px-2 py-1"
                      value={item.requestedQuantity}
                      onChange={(e) => updateItemQty(item.medicineId, e.target.value)}
                    />
                  ) : (
                    item.requestedQuantity
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {isDraft && (
        <section className="surface p-5">
          <h2 className="mb-3 font-bold text-slate-900">Select assigned agents</h2>
          {agents.length ? (
            <div className="flex flex-wrap gap-3">
              {agents.map((a) => (
                <label key={a._id} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedAgents.includes(String(a._id))}
                    onChange={() => toggleAgent(String(a._id))}
                  />
                  <span>{a.name}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No agents assigned to this shop yet.</p>
          )}
        </section>
      )}

      <section className="surface p-5">
        <h2 className="mb-3 font-bold text-slate-900">Quotation comparison ({quotations.length})</h2>
        {quotations.length ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {quotations.map((q) => (
              <article key={q._id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-slate-900">{q.agentId?.name || 'Agent'}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${statusBadge[q.status] || ''}`}>
                    {q.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">Distributor: {q.distributorId?.name || '—'}</p>
                <p className="number mt-3 text-xl font-bold text-slate-900">{formatINR(q.totals?.grandTotalPaise || 0)}</p>
                <p className="text-xs text-slate-500">
                  Available lines: {q.totals?.availableLines}/{q.items?.length} · Delivery: {new Date(q.deliveryDate).toLocaleDateString()}
                </p>
                <p className="text-xs text-slate-500">Valid until: {new Date(q.validUntil).toLocaleDateString()}</p>
                {q.status === 'submitted' && (
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleAccept(q._id)}
                      className="flex-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(q._id)}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No quotations submitted yet.</p>
        )}
      </section>

      {canCancel && (
        <section className="surface p-5">
          <h2 className="mb-2 font-bold text-slate-900">Cancel request</h2>
          <div className="flex flex-wrap gap-2">
            <input
              className="min-w-64 flex-1 rounded-lg border px-3 py-2 text-sm"
              placeholder="Reason for cancellation"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
            <button type="button" onClick={cancel} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white">
              Cancel request
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
