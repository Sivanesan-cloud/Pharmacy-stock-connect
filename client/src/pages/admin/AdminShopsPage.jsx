import { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, RefreshCw } from 'lucide-react';
import * as shopsApi from '../../services/shopService';
import { AdminAlert, AdminButton, AdminDialog, AdminField, AdminHeading, AdminPagination, AdminSearch, AdminSelect, AdminStatus, AdminTable, adminError } from './AdminUI';

const emptyShop = { shopName: '', registrationNumber: '', ownerId: '', phone: '', line1: '', city: '', state: '', pincode: '' };

export default function AdminShopsPage() {
  const [shops, setShops] = useState([]);
  const [owners, setOwners] = useState([]);
  const [form, setForm] = useState(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('');
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await shopsApi.listShops({ page, limit: 10, search: search || undefined, isActive: status === '' ? undefined : status === 'active' });
      setShops(data.items || []);
      setTotal(data.pagination?.total || 0);
      setPages(data.pagination?.pages || 1);
    } catch (requestError) {
      setError(adminError(requestError, 'Unable to load shops.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let active = true;
    shopsApi.listUsers({ role: 'owner', limit: 100 }).then((data) => { if (active) setOwners(data.items || []); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const openCreate = () => {
    setForm({ ...emptyShop });
    setFormError('');
  };

  const openEdit = (shop) => {
    setForm({
      _id: shop._id,
      shopName: shop.shopName || '',
      registrationNumber: shop.registrationNumber || '',
      ownerId: shop.ownerId?._id || shop.ownerId || '',
      originalOwnerId: shop.ownerId?._id || shop.ownerId || '',
      phone: shop.phone || '',
      line1: shop.address?.line1 || '',
      city: shop.address?.city || '',
      state: shop.address?.state || '',
      pincode: shop.address?.pincode || '',
    });
    setFormError('');
  };

  const saveShop = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setNotice('');
    const payload = {
      shopName: form.shopName.trim(),
      registrationNumber: form.registrationNumber.trim() || undefined,
      phone: form.phone.trim() || undefined,
      address: { line1: form.line1.trim(), city: form.city.trim(), state: form.state.trim(), pincode: form.pincode.trim() },
      ...(form._id ? (form.ownerId !== form.originalOwnerId ? { ownerId: form.ownerId || undefined } : {}) : { ownerId: form.ownerId }),
    };
    try {
      if (form._id) await shopsApi.updateShop(form._id, payload);
      else await shopsApi.createShop(payload);
      setForm(null);
      setNotice(form._id ? 'Shop details updated.' : 'Shop created.');
      await load();
    } catch (requestError) {
      setFormError(adminError(requestError, 'Unable to save this shop.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (shop) => {
    const nextActive = !shop.isActive;
    if (!window.confirm(`${nextActive ? 'Activate' : 'Deactivate'} ${shop.shopName}?`)) return;
    setError('');
    setNotice('');
    try {
      await shopsApi.setShopStatus(shop._id, nextActive);
      setNotice(`${shop.shopName} is now ${nextActive ? 'active' : 'inactive'}.`);
      await load();
    } catch (requestError) {
      setError(adminError(requestError, 'Unable to change shop status.'));
    }
  };

  const columns = [
    { key: 'shop', label: 'Shop', render: (shop) => <div><p className="font-semibold text-slate-900">{shop.shopName}</p><p className="mt-0.5 text-xs text-slate-500">{shop.registrationNumber || 'No registration number'}</p></div> },
    { key: 'owner', label: 'Owner', render: (shop) => <div><p>{shop.ownerId?.name || '—'}</p><p className="mt-0.5 text-xs text-slate-500">{shop.ownerId?.email || '—'}</p></div> },
    { key: 'location', label: 'Location', render: (shop) => [shop.address?.city, shop.address?.state].filter(Boolean).join(', ') || '—' },
    { key: 'status', label: 'Status', render: (shop) => <AdminStatus active={shop.isActive} /> },
    { key: 'actions', label: 'Actions', className: 'text-right', cellClassName: 'text-right', render: (shop) => <div className="flex justify-end gap-2"><AdminButton type="button" variant="secondary" onClick={() => openEdit(shop)}>Edit</AdminButton><AdminButton type="button" variant={shop.isActive ? 'danger' : 'secondary'} onClick={() => toggleStatus(shop)}>{shop.isActive ? 'Deactivate' : 'Activate'}</AdminButton></div> },
  ];

  return (
    <div className="space-y-6">
      <AdminHeading eyebrow="Platform administration" title="Shops" description="Create and maintain pharmacy workspaces and their owner assignments." action={<AdminButton type="button" onClick={openCreate}><Plus aria-hidden="true" size={17} /> Add shop</AdminButton>} />
      <AdminAlert tone="success" onDismiss={() => setNotice('')}>{notice}</AdminAlert>
      <AdminAlert>{error}</AdminAlert>
      <section className="surface flex flex-wrap items-end gap-3 p-4" aria-label="Shop filters">
        <AdminSearch value={searchText} onChange={(event) => setSearchText(event.target.value)} onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchText.trim()); }} placeholder="Search shop or city" />
        <AdminSelect label="Status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-full sm:w-44">
          <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </AdminSelect>
        <AdminButton type="button" variant="secondary" onClick={load} disabled={loading}><RefreshCw aria-hidden="true" size={16} /> Refresh</AdminButton>
      </section>
      {error ? <AdminButton type="button" variant="secondary" onClick={load}>Retry loading shops</AdminButton> : <AdminTable columns={columns} rows={shops} loading={loading} emptyMessage="No shops match these filters." />}
      <AdminPagination page={page} pages={pages} total={total} disabled={loading} onPageChange={setPage} />

      {form && (
        <AdminDialog title={form._id ? 'Edit shop' : 'Create shop'} description="Shop details and owner assignment." onClose={() => setForm(null)} wide>
          <form onSubmit={saveShop} className="space-y-4">
            {formError && <AdminAlert>{formError}</AdminAlert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <AdminField label="Shop name" required maxLength={120} value={form.shopName} onChange={(event) => setForm({ ...form, shopName: event.target.value })} />
              <AdminField label="Registration number" maxLength={80} value={form.registrationNumber} onChange={(event) => setForm({ ...form, registrationNumber: event.target.value })} />
              <AdminSelect label="Owner" required value={form.ownerId} onChange={(event) => setForm({ ...form, ownerId: event.target.value })} className="sm:col-span-2">
                <option value="">Choose an owner</option>{owners.map((owner) => <option key={owner._id} value={owner._id} disabled={!owner.isActive && String(owner._id) !== String(form.ownerId)}>{owner.name} · {owner.email}{owner.isActive ? '' : ' (inactive)'}</option>)}
              </AdminSelect>
              <AdminField label="Phone" type="tel" inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
              <AdminField label="Address line" value={form.line1} onChange={(event) => setForm({ ...form, line1: event.target.value })} />
              <AdminField label="City" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
              <AdminField label="State" value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value })} />
              <AdminField label="Pincode" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={form.pincode} onChange={(event) => setForm({ ...form, pincode: event.target.value })} />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</AdminButton>
              <AdminButton type="submit" disabled={saving}>{saving ? 'Saving…' : form._id ? 'Save changes' : 'Create shop'}</AdminButton>
            </div>
          </form>
        </AdminDialog>
      )}
    </div>
  );
}
