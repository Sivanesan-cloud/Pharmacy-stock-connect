import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Pill, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const dashboard = (role) => `/${role === 'super_admin' ? 'admin' : role}/dashboard`;
const genericCredentialsMessage = 'Email or password is incorrect.';

function loginError(error) {
  if (error.response?.status === 401) return genericCredentialsMessage;
  if (error.response?.status === 403) return 'This account is inactive. Contact your administrator for help.';
  if (error.response?.status === 429) return 'Too many sign-in attempts. Wait a little while, then try again.';
  return 'Sign in is temporarily unavailable. Check your connection and try again.';
}

export default function Login() {
  const { user, loading, login, sessionNotice } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const notice = location.state?.notice || sessionNotice;

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#edf3f1] p-6"><p role="status" className="text-sm text-slate-600">Restoring your session…</p></main>;
  if (user) return <Navigate to={dashboard(user.role)} replace />;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const loggedInUser = await login(email.trim(), password);
      navigate(dashboard(loggedInUser.role), { replace: true });
    } catch (requestError) {
      setError(loginError(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-screen bg-[#edf3f1] lg:grid-cols-[1.1fr_.9fr]">
      <section className="hidden bg-[#14213d] p-12 text-white lg:flex lg:flex-col lg:justify-between" aria-label="PharmaStock Connect">
        <div className="flex items-center gap-3"><span className="brand-mark"><Pill aria-hidden="true" size={21} /></span><span className="text-lg font-bold">PharmaStock</span></div>
        <div className="max-w-lg"><p className="mb-5 text-sm font-semibold text-[#f4b942]">A clearer dispensary day</p><h1 className="text-5xl font-bold leading-tight tracking-tight text-balance">Keep every batch, invoice, and shelf within reach.</h1><p className="mt-6 max-w-md text-lg leading-8 text-slate-300">A workspace designed for the practical rhythm of pharmacy operations.</p></div>
        <p className="flex items-center gap-2 text-sm text-slate-400"><ShieldCheck aria-hidden="true" size={16} /> Secure role-based access</p>
      </section>

      <section className="grid place-items-center p-5 sm:p-8">
        <form onSubmit={submit} className="surface w-full max-w-md p-7 sm:p-9" aria-labelledby="login-title">
          <div className="mb-8 lg:hidden"><div className="flex items-center gap-3"><span className="brand-mark"><Pill aria-hidden="true" size={18} /></span><span className="font-bold">PharmaStock</span></div></div>
          <p className="text-sm font-semibold text-teal-700">Sign in</p>
          <h1 id="login-title" className="page-title mt-2 text-3xl font-bold text-slate-900">Welcome back</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">Use the account provided by your pharmacy administrator.</p>

          {notice && <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">{notice}</p>}
          {error && <p className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}

          <div className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-semibold text-slate-700">Email</label>
              <input id="login-email" name="email" autoComplete="username" spellCheck="false" type="email" inputMode="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 shadow-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:bg-slate-100" placeholder="name@pharmacy.com" />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-sm font-semibold text-slate-700">Password</label>
              <div className="relative mt-1.5">
                <input id="login-password" name="password" autoComplete="current-password" type={showPassword ? 'text' : 'password'} required value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-12 shadow-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:bg-slate-100" />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} disabled={busy} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-slate-600 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700 disabled:opacity-50" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>

          <button type="submit" disabled={busy || !email.trim() || !password} className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-3 font-semibold text-white shadow-sm transition hover:bg-teal-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60" aria-live="polite">
            {busy ? 'Signing in…' : <>Sign in <ArrowRight aria-hidden="true" size={17} /></>}
          </button>
        </form>
      </section>
    </main>
  );
}
