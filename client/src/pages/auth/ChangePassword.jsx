import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const initialForm = { currentPassword: '', newPassword: '', confirmPassword: '' };

export default function ChangePassword() {
  const { changePassword } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [visible, setVisible] = useState({ current: false, next: false, confirm: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const update = (key) => (event) => {
    setForm((value) => ({ ...value, [key]: event.target.value }));
    setError('');
    setSuccess(false);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (form.newPassword.length < 8) return setError('Your new password must be at least 8 characters.');
    if (form.newPassword !== form.confirmPassword) return setError('The new passwords do not match.');
    setBusy(true);
    setError('');
    setSuccess(false);
    try {
      await changePassword(form.currentPassword, form.newPassword);
      setForm(initialForm);
      setSuccess(true);
    } catch (requestError) {
      if (requestError.response?.status === 400) setError(requestError.response.data.message || 'The current password could not be verified.');
      else if (requestError.response?.status === 429) setError('Too many requests. Wait a little while, then try again.');
      else setError('Unable to change your password right now. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const passwordField = (id, label, key, visibilityKey, autocomplete) => (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-700">{label}</label>
      <div className="relative mt-1.5">
        <input id={id} name={key} type={visible[visibilityKey] ? 'text' : 'password'} autoComplete={autocomplete} required minLength={key === 'currentPassword' ? undefined : 8} value={form[key]} onChange={update(key)} disabled={busy} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-12 shadow-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:bg-slate-100" />
        <button type="button" onClick={() => setVisible((value) => ({ ...value, [visibilityKey]: !value[visibilityKey] }))} disabled={busy} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-slate-600 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700 disabled:opacity-50" aria-label={`${visible[visibilityKey] ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible[visibilityKey]}>
          {visible[visibilityKey] ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );

  return (
    <section className="mx-auto max-w-xl space-y-6">
      <div><p className="text-sm font-semibold text-teal-700">Account security</p><h1 className="page-title mt-1 flex items-center gap-2 text-3xl font-bold text-slate-900"><KeyRound aria-hidden="true" size={25} /> Change password</h1><p className="mt-2 text-sm text-slate-600">Choose a new password with at least 8 characters.</p></div>
      <form onSubmit={submit} className="surface space-y-5 p-5 sm:p-7" aria-labelledby="password-form-title">
        <h2 id="password-form-title" className="sr-only">Change your password</h2>
        {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
        {success && <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status"><CheckCircle2 size={18} aria-hidden="true" /> Password changed successfully.</p>}
        {passwordField('current-password', 'Current password', 'currentPassword', 'current', 'current-password')}
        {passwordField('new-password', 'New password', 'newPassword', 'next', 'new-password')}
        {passwordField('confirm-password', 'Confirm new password', 'confirmPassword', 'confirm', 'new-password')}
        <button type="submit" disabled={busy || !form.currentPassword || !form.newPassword || !form.confirmPassword} className="inline-flex w-full items-center justify-center rounded-lg bg-teal-700 px-4 py-3 font-semibold text-white hover:bg-teal-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? 'Changing password…' : 'Change password'}
        </button>
      </form>
    </section>
  );
}
