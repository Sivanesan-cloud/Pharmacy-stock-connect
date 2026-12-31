import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import * as shopsApi from '../../services/shopService';
import { AdminAlert, AdminButton, AdminDialog, AdminField, AdminHeading, AdminPagination, AdminSearch, AdminSelect, AdminStatus, AdminTable, adminError } from './AdminUI';

const roleOptions = [
  { value: 'owner', label: 'Owners' },
  { value: 'agent', label: 'Agents' },
  { value: 'distributor', label: 'Distributors' },
];
const emptyForm = { name: '', email: '', phone: '', password: '', role: 'owner' };

export default function AdminUsersPage() {
  const [role, setRole] = useState('owner');
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await shopsApi.listUsers({
        role,
        page,
        limit: 10,
        search: search || undefined,
        isActive: status === '' ? undefined : status === 'active',
      });
      setUsers(data.items || []);
      setTotal(data.pagination?.total || 0);
      setPages(data.pagination?.pages || 1);
    } catch (requestError) {
      setError(adminError(requestError, 'Unable to load users.'));
    } finally {
      setLoading(false);
    }
  }, [role, page, search, status]);

  useEffect(() => { load(); }, [load]);

  const createUser = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setNotice('');
    try {
      await shopsApi.createUser({ ...form, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined });
      setRole(form.role);
      setSearch('');
      setSearchText('');
      setStatus('');
      setPage(1);
      setForm(null);
      setNotice(`${form.role[0].toUpperCase()}${form.role.slice(1)} account created.`);
      await shopsApi.listUsers({ role: form.role, page: 1, limit: 10 }).then((data) => {
        setUsers(data.items || []);
        setTotal(data.pagination?.total || 0);
        setPages(data.pagination?.pages || 1);
      });
    } catch (requestError) {
      setFormError(adminError(requestError, 'Unable to create this user account.'));
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'name', label: 'User', render: (user) => <div><p className="font-semibold text-slate-900">{user.name}</p><p className="mt-0.5 text-xs text-slate-500">{user.email}</p></div> },
    { key: 'role', label: 'Role', render: (user) => <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">{user.role.replace('_', ' ')}</span> },
    { key: 'phone', label: 'Phone', render: (user) => user.phone || '—' },
    { key: 'status', label: 'Status', render: (user) => <AdminStatus active={user.isActive} /> },
    { key: 'created', label: 'Created', render: (user) => user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—' },
  ];

  return (
    <div className="space-y-6">
      <AdminHeading eyebrow="Platform administration" title="Users" description="Create and review owner, agent, and distributor accounts." action={<AdminButton type="button" onClick={() => { setForm({ ...emptyForm, role }); setFormError(''); }}><Plus aria-hidden="true" size={17} /> Add user</AdminButton>} />
      <AdminAlert tone="success" onDismiss={() => setNotice('')}>{notice}</AdminAlert>
      <AdminAlert>{error}</AdminAlert>
      <section className="surface space-y-4 p-4" aria-label="User filters">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter user role">
          {roleOptions.map((option) => <button key={option.value} type="button" aria-pressed={role === option.value} onClick={() => { setRole(option.value); setPage(1); }} className={`min-h-10 rounded-lg border px-3.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${role === option.value ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{option.label}</button>)}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <AdminSearch value={searchText} onChange={(event) => setSearchText(event.target.value)} onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchText.trim()); }} placeholder="Search name, email, or phone" />
          <AdminSelect label="Status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-full sm:w-44">
            <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
          </AdminSelect>
          <AdminButton type="button" variant="secondary" onClick={load} disabled={loading}><RefreshCw aria-hidden="true" size={16} /> Refresh</AdminButton>
        </div>
      </section>
      {error ? <AdminButton type="button" variant="secondary" onClick={load}>Retry loading users</AdminButton> : <AdminTable columns={columns} rows={users} loading={loading} emptyMessage={`No ${roleOptions.find((item) => item.value === role)?.label.toLowerCase()} match these filters.`} />}
      <AdminPagination page={page} pages={pages} total={total} disabled={loading} onPageChange={setPage} />

      {form && (
        <AdminDialog title="Create user account" description="New accounts can sign in using the role assigned here." onClose={() => setForm(null)}>
          <form onSubmit={createUser} className="space-y-4">
            {formError && <AdminAlert>{formError}</AdminAlert>}
            <AdminSelect label="Role" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
              {roleOptions.map((option) => <option key={option.value} value={option.value}>{option.value[0].toUpperCase() + option.value.slice(1)}</option>)}
            </AdminSelect>
            <AdminField label="Full name" autoComplete="name" required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            <AdminField label="Email" type="email" autoComplete="email" required maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            <AdminField label="Phone" type="tel" inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
            <AdminField label="Temporary password" type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</AdminButton>
              <AdminButton type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create account'}</AdminButton>
            </div>
          </form>
        </AdminDialog>
      )}
    </div>
  );
}
