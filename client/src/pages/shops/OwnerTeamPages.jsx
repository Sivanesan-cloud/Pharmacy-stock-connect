import { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldCheck, UserRoundPlus, UsersRound } from 'lucide-react';
import * as shopsApi from '../../services/shopService';

const fail = (error) => error.response?.data?.message || 'Unable to complete this action.';
const buttonClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryClass = 'inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700';

function ShopSelector({ shops, shopId, onChange }) {
  return <label className="block min-w-56 text-sm font-semibold text-slate-700">Shop<select aria-label="Select shop" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={shopId} onChange={(event) => onChange(event.target.value)}>{shops.map((shop) => <option key={shop._id} value={shop._id}>{shop.shopName}</option>)}</select></label>;
}

function useOwnerShops() {
  const [shops, setShops] = useState([]);
  const [shopId, setShopId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    shopsApi.listShops({ limit: 100 }).then((data) => {
      if (!active) return;
      setShops(data.items || []);
      setShopId(data.items?.[0]?._id || '');
    }).catch((requestError) => { if (active) setError(fail(requestError)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return { shops, shopId, setShopId, loading, error };
}

export function OwnerEmployeesPage() {
  const shopState = useOwnerShops();
  const { shops, shopId, setShopId } = shopState;
  const [employees, setEmployees] = useState([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!shopId) { setEmployees([]); setLoading(false); return; }
    setLoading(true);
    setError('');
    try { setEmployees((await shopsApi.listEmployees(shopId)).employees || []); }
    catch (requestError) { setError(fail(requestError)); }
    finally { setLoading(false); }
  }, [shopId]);
  useEffect(() => { load(); }, [load]);

  const create = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await shopsApi.createEmployee(shopId, { ...form, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined });
      setForm(null);
      setNotice('Employee account created.');
      await load();
    } catch (requestError) { setError(fail(requestError)); }
    finally { setSaving(false); }
  };

  const toggle = async (employee) => {
    const active = !employee.isActive;
    if (!window.confirm(`${active ? 'Activate' : 'Deactivate'} ${employee.name}?`)) return;
    setError('');
    setNotice('');
    try { await shopsApi.updateEmployee(shopId, employee._id, { isActive: active }); setNotice(`${employee.name} is now ${active ? 'active' : 'inactive'}.`); await load(); }
    catch (requestError) { setError(fail(requestError)); }
  };

  const filtered = employees.filter((employee) => `${employee.name} ${employee.email} ${employee.phone || ''}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold text-teal-700">Team management</p><h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Employees</h1><p className="mt-2 text-sm text-slate-600">Create staff sign-ins and manage access to your selected shop.</p></div><button type="button" className={buttonClass} onClick={() => setForm({ name: '', email: '', phone: '', password: '' })} disabled={!shopId}><Plus aria-hidden="true" size={17} /> Add employee</button></div>
      {shopState.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{shopState.error}</p>}
      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
      {notice && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      <section className="surface flex flex-wrap items-end gap-4 p-4"><ShopSelector shops={shops} shopId={shopId} onChange={setShopId} /><label className="min-w-56 flex-1 text-sm font-semibold text-slate-700">Search employees<input type="search" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" placeholder="Name, email, or phone" value={search} onChange={(event) => setSearch(event.target.value)} /></label></section>
      <section className="surface overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[38rem] text-left text-sm"><thead className="bg-slate-50"><tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Access</th></tr></thead><tbody>{shopState.loading || loading ? <tr><td colSpan="4" className="px-4 py-12 text-center text-slate-500" role="status">Loading employees…</td></tr> : filtered.length ? filtered.map((employee) => <tr key={employee._id} className="border-t border-slate-100"><td className="px-4 py-3"><p className="font-semibold text-slate-900">{employee.name}</p><p className="text-xs text-slate-500">{employee.email}</p></td><td className="px-4 py-3">{employee.phone || '—'}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${employee.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{employee.isActive ? 'Active' : 'Inactive'}</span></td><td className="px-4 py-3 text-right"><button type="button" className={secondaryClass} onClick={() => toggle(employee)}>{employee.isActive ? 'Deactivate' : 'Activate'}</button></td></tr>) : <tr><td colSpan="4" className="px-4 py-12 text-center text-slate-500">No employees match this shop and search.</td></tr>}</tbody></table></div></section>
      {form && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/55 p-4"><section role="dialog" aria-modal="true" aria-labelledby="new-employee-title" className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><h2 id="new-employee-title" className="text-xl font-bold text-slate-900">Create employee account</h2><form onSubmit={create} className="mt-5 space-y-4"><label className="block text-sm font-semibold">Full name<input required autoComplete="name" maxLength={100} className="mt-1 block min-h-10 w-full rounded-lg border px-3 py-2 font-normal" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label className="block text-sm font-semibold">Email<input required type="email" autoComplete="email" maxLength={254} className="mt-1 block min-h-10 w-full rounded-lg border px-3 py-2 font-normal" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label className="block text-sm font-semibold">Phone<input type="tel" className="mt-1 block min-h-10 w-full rounded-lg border px-3 py-2 font-normal" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label><label className="block text-sm font-semibold">Temporary password<input required type="password" autoComplete="new-password" minLength={8} className="mt-1 block min-h-10 w-full rounded-lg border px-3 py-2 font-normal" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>{error && <p className="text-sm text-red-700" role="alert">{error}</p>}<div className="flex justify-end gap-2 border-t pt-4"><button type="button" className={secondaryClass} onClick={() => setForm(null)}>Cancel</button><button type="submit" className={buttonClass} disabled={saving}>{saving ? 'Creating…' : 'Create employee'}</button></div></form></section></div>}
    </div>
  );
}

export function OwnerAgentsPage() {
  const shopState = useOwnerShops();
  const { shops, shopId, setShopId } = shopState;
  const [assigned, setAssigned] = useState([]);
  const [available, setAvailable] = useState([]);
  const [agentId, setAgentId] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!shopId) { setAssigned([]); setAvailable([]); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const [current, options] = await Promise.all([shopsApi.listAgents(shopId), shopsApi.listAvailableAgents(shopId)]);
      setAssigned(current.agents || []);
      setAvailable(options.agents || []);
      setAgentId((currentValue) => (options.agents || []).some((agent) => agent._id === currentValue) ? currentValue : options.agents?.[0]?._id || '');
    } catch (requestError) { setError(fail(requestError)); }
    finally { setLoading(false); }
  }, [shopId]);
  useEffect(() => { load(); }, [load]);

  const assign = async (event) => {
    event.preventDefault();
    if (!agentId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try { await shopsApi.assignAgent(shopId, agentId); setNotice('Agent assigned to this shop.'); await load(); }
    catch (requestError) { setError(fail(requestError)); }
    finally { setSaving(false); }
  };

  const remove = async (agent) => {
    if (!window.confirm(`Remove ${agent.name} from this shop?`)) return;
    setError('');
    setNotice('');
    try { await shopsApi.removeAgent(shopId, agent._id); setNotice(`${agent.name} was removed from this shop.`); await load(); }
    catch (requestError) { setError(fail(requestError)); }
  };

  const filtered = assigned.filter((agent) => `${agent.name} ${agent.email} ${agent.phone || ''}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold text-teal-700">Team management</p><h1 className="page-title mt-1 text-3xl font-bold text-slate-900">Agents</h1><p className="mt-2 text-sm text-slate-600">Assign active agents to a shop and manage its agent access.</p></div><ShopSelector shops={shops} shopId={shopId} onChange={setShopId} /></div>
      {shopState.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{shopState.error}</p>}
      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
      {notice && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      <section className="surface flex flex-wrap items-end gap-3 p-4"><form onSubmit={assign} className="flex min-w-0 flex-1 flex-wrap items-end gap-3"><label className="min-w-56 flex-1 text-sm font-semibold text-slate-700">Active agent<select className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={agentId} onChange={(event) => setAgentId(event.target.value)} disabled={!available.length}><option value="">{available.length ? 'Select an agent' : 'No unassigned agents available'}</option>{available.map((agent) => <option key={agent._id} value={agent._id}>{agent.name} · {agent.email}</option>)}</select></label><button type="submit" className={buttonClass} disabled={saving || !agentId}><UserRoundPlus aria-hidden="true" size={17} /> {saving ? 'Assigning…' : 'Assign agent'}</button></form><label className="min-w-56 flex-1 text-sm font-semibold text-slate-700">Search assigned agents<input type="search" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" placeholder="Name or email" value={search} onChange={(event) => setSearch(event.target.value)} /></label></section>
      <section className="surface overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[35rem] text-left text-sm"><thead className="bg-slate-50"><tr><th className="px-4 py-3">Assigned agent</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3 text-right">Assignment</th></tr></thead><tbody>{shopState.loading || loading ? <tr><td colSpan="3" className="px-4 py-12 text-center text-slate-500" role="status">Loading agents…</td></tr> : filtered.length ? filtered.map((agent) => <tr key={agent._id} className="border-t border-slate-100"><td className="px-4 py-3"><p className="font-semibold text-slate-900">{agent.name}</p><p className="text-xs text-slate-500">{agent.email}</p></td><td className="px-4 py-3">{agent.phone || '—'}</td><td className="px-4 py-3 text-right"><button type="button" className={`${secondaryClass} border-red-200 text-red-700 hover:bg-red-50`} onClick={() => remove(agent)}><ShieldCheck aria-hidden="true" size={15} /> Remove</button></td></tr>) : <tr><td colSpan="3" className="px-4 py-14 text-center"><UsersRound aria-hidden="true" size={25} className="mx-auto text-slate-300" /><p className="mt-2 text-sm text-slate-600">No agents are assigned to this shop.</p></td></tr>}</tbody></table></div></section>
    </div>
  );
}
