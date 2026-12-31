import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import * as medicineApi from '../../services/medicineService';
import { AdminAlert, AdminButton, AdminDialog, AdminField, AdminHeading, AdminPagination, AdminSearch, AdminSelect, AdminStatus, AdminTable, adminError } from './AdminUI';

const emptyMedicine = {
  medicineName: '', brandName: '', genericName: '', category: '', manufacturer: '', strength: '',
  dosageForm: 'tablet', scheduleType: 'none', gstRatePercent: '12', requiresPrescription: false, hsnCode: '',
};
const forms = ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'inhaler', 'powder', 'other'];

export default function AdminMedicinesPage() {
  const [medicines, setMedicines] = useState([]);
  const [form, setForm] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [prescriptionFilter, setPrescriptionFilter] = useState('');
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
      const data = await medicineApi.listMedicines({
        q: search || undefined,
        isActive: activeFilter === '' ? undefined : activeFilter === 'active',
        requiresPrescription: prescriptionFilter === '' ? undefined : prescriptionFilter === 'yes',
        page,
        limit: 10,
      });
      setMedicines(data.items || []);
      setTotal(data.pagination?.total || 0);
      setPages(data.pagination?.pages || Math.max(1, Math.ceil((data.pagination?.total || 0) / (data.pagination?.limit || 10))));
    } catch (requestError) {
      setError(adminError(requestError, 'Unable to load the medicine catalogue.'));
    } finally {
      setLoading(false);
    }
  }, [search, activeFilter, prescriptionFilter, page]);

  useEffect(() => { load(); }, [load]);

  const editMedicine = (medicine) => {
    setForm({ ...emptyMedicine, ...medicine, gstRatePercent: String(medicine.gstRatePercent ?? 12) });
    setFormError('');
  };

  const saveMedicine = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setNotice('');
    const payload = {
      medicineName: form.medicineName.trim(),
      brandName: form.brandName.trim(),
      genericName: form.genericName.trim(),
      category: form.category.trim(),
      manufacturer: form.manufacturer.trim(),
      strength: form.strength.trim(),
      dosageForm: form.dosageForm,
      scheduleType: form.scheduleType,
      requiresPrescription: Boolean(form.requiresPrescription || ['H', 'H1'].includes(form.scheduleType)),
      hsnCode: form.hsnCode.trim(),
      gstRatePercent: Number(form.gstRatePercent),
    };
    try {
      if (form._id) await medicineApi.updateMedicine(form._id, payload);
      else await medicineApi.createMedicine(payload);
      setForm(null);
      setNotice(form._id ? 'Medicine details updated.' : 'Medicine added to the catalogue.');
      await load();
    } catch (requestError) {
      setFormError(adminError(requestError, 'Unable to save this medicine.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (medicine) => {
    const nextActive = !medicine.isActive;
    if (!window.confirm(`${nextActive ? 'Activate' : 'Deactivate'} ${medicine.medicineName}?`)) return;
    setError('');
    setNotice('');
    try {
      await medicineApi.setMedicineStatus(medicine._id, nextActive);
      setNotice(`${medicine.medicineName} is now ${nextActive ? 'active' : 'inactive'}.`);
      await load();
    } catch (requestError) {
      setError(adminError(requestError, 'Unable to change medicine status.'));
    }
  };

  const columns = [
    { key: 'medicine', label: 'Medicine', render: (item) => <div><p className="font-semibold text-slate-900">{item.medicineName}</p><p className="mt-0.5 text-xs text-slate-500">{[item.brandName, item.strength].filter(Boolean).join(' · ') || item.genericName || '—'}</p></div> },
    { key: 'form', label: 'Form', render: (item) => <span className="capitalize">{item.dosageForm}</span> },
    { key: 'schedule', label: 'Schedule', render: (item) => item.scheduleType || 'none' },
    { key: 'gst', label: 'GST', render: (item) => `${item.gstRatePercent ?? 0}%` },
    { key: 'status', label: 'Status', render: (item) => <AdminStatus active={item.isActive !== false} /> },
    { key: 'actions', label: 'Actions', className: 'text-right', cellClassName: 'text-right', render: (item) => <div className="flex justify-end gap-2"><AdminButton type="button" variant="secondary" onClick={() => editMedicine(item)}>Edit</AdminButton><AdminButton type="button" variant={item.isActive !== false ? 'danger' : 'secondary'} onClick={() => toggleStatus(item)}>{item.isActive !== false ? 'Deactivate' : 'Activate'}</AdminButton></div> },
  ];

  return (
    <div className="space-y-6">
      <AdminHeading eyebrow="Platform administration" title="Medicine catalogue" description="Maintain the shared medicine catalogue and its schedule and GST details." action={<AdminButton type="button" onClick={() => { setForm({ ...emptyMedicine }); setFormError(''); }}><Plus aria-hidden="true" size={17} /> Add medicine</AdminButton>} />
      <AdminAlert tone="success" onDismiss={() => setNotice('')}>{notice}</AdminAlert>
      <AdminAlert>{error}</AdminAlert>
      <section className="surface flex flex-wrap items-end gap-3 p-4" aria-label="Medicine filters">
        <AdminSearch value={searchText} onChange={(event) => setSearchText(event.target.value)} onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchText.trim()); }} placeholder="Search catalogue" />
        <AdminSelect label="Status" value={activeFilter} onChange={(event) => { setActiveFilter(event.target.value); setPage(1); }} className="w-full sm:w-40">
          <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </AdminSelect>
        <AdminSelect label="Prescription" value={prescriptionFilter} onChange={(event) => { setPrescriptionFilter(event.target.value); setPage(1); }} className="w-full sm:w-44">
          <option value="">All medicines</option><option value="yes">Prescription required</option><option value="no">No prescription</option>
        </AdminSelect>
        <AdminButton type="button" variant="secondary" onClick={load} disabled={loading}><RefreshCw aria-hidden="true" size={16} /> Refresh</AdminButton>
      </section>
      {error ? <AdminButton type="button" variant="secondary" onClick={load}>Retry loading catalogue</AdminButton> : <AdminTable columns={columns} rows={medicines} loading={loading} emptyMessage="No medicines match these filters." />}
      <AdminPagination page={page} pages={pages} total={total} disabled={loading} onPageChange={setPage} />

      {form && (
        <AdminDialog title={form._id ? 'Edit medicine' : 'Add medicine'} description="Catalogue details are shared by pharmacy workspaces." onClose={() => setForm(null)} wide>
          <form onSubmit={saveMedicine} className="space-y-4">
            {formError && <AdminAlert>{formError}</AdminAlert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <AdminField label="Medicine name" required maxLength={120} value={form.medicineName} onChange={(event) => setForm({ ...form, medicineName: event.target.value })} className="sm:col-span-2" />
              <AdminField label="Brand" value={form.brandName || ''} onChange={(event) => setForm({ ...form, brandName: event.target.value })} />
              <AdminField label="Generic name" value={form.genericName || ''} onChange={(event) => setForm({ ...form, genericName: event.target.value })} />
              <AdminField label="Strength" value={form.strength || ''} onChange={(event) => setForm({ ...form, strength: event.target.value })} />
              <AdminField label="Category" value={form.category || ''} onChange={(event) => setForm({ ...form, category: event.target.value })} />
              <AdminField label="Manufacturer" value={form.manufacturer || ''} onChange={(event) => setForm({ ...form, manufacturer: event.target.value })} />
              <AdminField label="HSN code" value={form.hsnCode || ''} onChange={(event) => setForm({ ...form, hsnCode: event.target.value })} />
              <AdminSelect label="Dosage form" value={form.dosageForm} onChange={(event) => setForm({ ...form, dosageForm: event.target.value })}>
                {forms.map((item) => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}
              </AdminSelect>
              <AdminSelect label="Schedule" value={form.scheduleType || 'none'} onChange={(event) => setForm({ ...form, scheduleType: event.target.value })}>
                <option value="none">None</option><option value="H">H</option><option value="H1">H1</option><option value="X">X</option>
              </AdminSelect>
              <AdminSelect label="GST rate" value={form.gstRatePercent} onChange={(event) => setForm({ ...form, gstRatePercent: event.target.value })}>
                {[0, 5, 12, 18].map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
              </AdminSelect>
              <label className="flex min-h-10 items-center gap-2 self-end rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={Boolean(form.requiresPrescription)} onChange={(event) => setForm({ ...form, requiresPrescription: event.target.checked })} className="h-4 w-4 accent-teal-700" />
                Prescription required
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton type="button" variant="secondary" onClick={() => setForm(null)}>Cancel</AdminButton>
              <AdminButton type="submit" disabled={saving}>{saving ? 'Saving…' : form._id ? 'Save changes' : 'Add medicine'}</AdminButton>
            </div>
          </form>
        </AdminDialog>
      )}
    </div>
  );
}
