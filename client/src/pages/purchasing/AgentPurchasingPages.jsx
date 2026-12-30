import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as purchasing from '../../services/purchasingService';
import { formatINR, rupeesToPaise } from '../../utils/money';

const fail = (e) => e.response?.data?.message || 'Unable to complete the request';

export function AgentRequestsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    purchasing
      .listAgentRequests()
      .then((d) => setItems(d.items || []))
      .catch((e) => setError(fail(e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <p className="text-sm font-semibold text-teal-700">Agent workspace</p>
        <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Assigned purchase requests</h1>
      </div>

      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {loading ? (
        <div className="surface p-8 text-center text-sm text-slate-500">Loading assigned requests…</div>
      ) : items.length ? (
        <div className="surface divide-y divide-slate-100 overflow-hidden">
          {items.map((pr) => (
            <Link
              key={pr._id}
              to={`/agent/requests/${pr._id}`}
              className="flex flex-wrap items-center justify-between gap-3 p-4 transition hover:bg-slate-50"
            >
              <div>
                <p className="font-semibold text-slate-900">{pr.requestNumber}</p>
                <p className="text-xs text-slate-500">
                  {pr.shopId?.shopName || 'Shop'} · {pr.items?.length || 0} items
                </p>
              </div>
              <span className="rounded-full bg-teal-100 px-2.5 py-1 text-xs font-bold uppercase text-teal-800">
                {pr.status}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="surface p-10 text-center text-sm text-slate-500">No purchase requests assigned to you.</div>
      )}
    </div>
  );
}

export function AgentQuotePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [pr, setPr] = useState(null);
  const [lines, setLines] = useState([]);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    purchasing
      .getPurchaseRequest(id)
      .then(({ purchaseRequest }) => {
        setPr(purchaseRequest);
        setLines(
          (purchaseRequest.items || []).map((item) => ({
            medicineId: item.medicineId,
            medicineName: item.medicineName,
            strength: item.strength,
            requestedQuantity: item.requestedQuantity,
            unitPriceRupees: '0',
            availableQuantity: item.requestedQuantity,
          }))
        );
      })
      .catch((e) => setError(fail(e)))
      .finally(() => setLoading(false));
  }, [id]);

  const updateLine = (idx, patch) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await purchasing.submitQuotation(id, {
        deliveryDate,
        validUntil,
        items: lines.map((l) => ({
          medicineId: l.medicineId,
          unitPricePaise: rupeesToPaise(l.unitPriceRupees),
          availableQuantity: Number(l.availableQuantity),
        })),
      });
      navigate('/agent/quotations');
    } catch (err) {
      setError(fail(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="surface p-8 text-center text-sm text-slate-500">Loading request…</div>;
  if (!pr) return <p className="text-red-600">{error || 'Request not found'}</p>;

  return (
    <div className="max-w-4xl">
      <h1 className="page-title mb-2 text-2xl font-bold text-slate-900">Submit quotation · {pr.requestNumber}</h1>
      <p className="mb-6 text-sm text-slate-500">Enter unit prices in rupees (excluding GST) and available quantities.</p>

      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <form onSubmit={submit} className="surface space-y-5 p-5">
        <div className="space-y-3">
          {lines.map((l, idx) => (
            <div key={l.medicineId} className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-[1fr_9rem_9rem]">
              <div>
                <p className="font-semibold text-slate-900">{l.medicineName} {l.strength}</p>
                <p className="text-xs text-slate-500">Requested: {l.requestedQuantity}</p>
              </div>
              <label className="text-xs font-semibold text-slate-600">
                Unit price (₹)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  className="mt-1 w-full rounded border px-2 py-1.5 text-sm"
                  value={l.unitPriceRupees}
                  onChange={(e) => updateLine(idx, { unitPriceRupees: e.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Available qty
                <input
                  type="number"
                  min="0"
                  max={l.requestedQuantity}
                  required
                  className="mt-1 w-full rounded border px-2 py-1.5 text-sm"
                  value={l.availableQuantity}
                  onChange={(e) => updateLine(idx, { availableQuantity: e.target.value })}
                />
              </label>
            </div>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">
            Delivery date
            <input type="date" required className="mt-1 w-full rounded-lg border px-3 py-2" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Valid until
            <input type="date" required className="mt-1 w-full rounded-lg border px-3 py-2" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting || !['approved', 'quoted'].includes(pr.status)}
          className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {submitting ? 'Submitting…' : 'Submit quotation'}
        </button>
      </form>
    </div>
  );
}

export function AgentQuotationsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    purchasing
      .listAgentQuotations()
      .then((d) => setItems(d.items || []))
      .catch((e) => setError(fail(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-4xl">
      <h1 className="page-title mb-6 text-3xl font-bold text-slate-900">My quotations</h1>
      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? (
        <div className="surface p-8 text-center text-sm text-slate-500">Loading quotations…</div>
      ) : items.length ? (
        <div className="surface divide-y divide-slate-100 overflow-hidden">
          {items.map((q) => (
            <div key={q._id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-semibold text-slate-900">{q.requestId?.requestNumber || 'Request'}</p>
                <p className="text-xs text-slate-500">
                  Total: {formatINR(q.totals?.grandTotalPaise || 0)} · Valid until {new Date(q.validUntil).toLocaleDateString()}
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold uppercase text-slate-700">
                {q.status}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="surface p-10 text-center text-sm text-slate-500">You have not submitted any quotations yet.</div>
      )}
    </div>
  );
}
