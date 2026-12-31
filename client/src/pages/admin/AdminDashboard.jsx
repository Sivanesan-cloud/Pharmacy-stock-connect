import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, Building2, FileClock, Pill, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import * as shopsApi from '../../services/shopService';
import { AdminAlert, AdminHeading } from './AdminUI';

const roleLabels = { owner: 'Owners', agent: 'Agents', distributor: 'Distributors' };

export default function AdminDashboard() {
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [shopResult, ...userResults] = await Promise.all([
          shopsApi.listShops({ limit: 1 }),
          ...Object.keys(roleLabels).map((role) => shopsApi.listUsers({ role, limit: 1 })),
        ]);
        if (!active) return;
        const roleCounts = Object.fromEntries(Object.keys(roleLabels).map((role, index) => [role, userResults[index].pagination?.total || 0]));
        setCounts({ shops: shopResult.pagination?.total || 0, users: Object.values(roleCounts).reduce((total, value) => total + value, 0), roles: roleCounts });
      } catch (requestError) {
        if (active) setError(requestError.response?.data?.message || 'Unable to load workspace counts.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, []);

  const cards = [
    { label: 'Registered shops', value: counts?.shops, icon: Building2, color: 'bg-teal-50 text-teal-800', to: '/admin/shops' },
    { label: 'Managed users', value: counts?.users, icon: UsersRound, color: 'bg-blue-50 text-blue-800', to: '/admin/users' },
    ...Object.entries(roleLabels).map(([role, label]) => ({ label, value: counts?.roles[role], icon: UsersRound, color: 'bg-amber-50 text-amber-800', to: '/admin/users' })),
  ];

  return (
    <div className="space-y-7">
      <AdminHeading eyebrow="Platform overview" title="Super Admin dashboard" description="A clear view of registered pharmacy shops and platform accounts." />
      <AdminAlert>{error}</AdminAlert>
      <section aria-label="Platform counts" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, color, to }) => (
          <Link key={label} to={to} className="surface group p-5 transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700">
            <div className="flex items-start justify-between gap-3">
              <span className={`grid h-11 w-11 place-items-center rounded-xl ${color}`}><Icon aria-hidden="true" size={20} /></span>
              <ArrowUpRight aria-hidden="true" size={17} className="text-slate-400 transition group-hover:text-teal-700" />
            </div>
            <p className="mt-5 text-sm font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-slate-900" aria-live="polite">{loading ? '…' : value}</p>
          </Link>
        ))}
      </section>

      <section className="surface p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700"><Activity aria-hidden="true" size={20} /></span>
          <div>
            <h2 className="font-bold text-slate-900">Platform administration</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">Manage shop access, user accounts, the shared medicine catalogue, compliance history, and operational reports.</p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {[
            ['/admin/shops', Building2, 'Shops', 'Create, update, and activate shops.'],
            ['/admin/users', UsersRound, 'Users', 'Create owner, agent, and distributor accounts.'],
            ['/admin/medicines', Pill, 'Medicine catalogue', 'Search and maintain shared medicines.'],
            ['/admin/audit-logs', FileClock, 'Audit logs', 'Review platform activity and changes.'],
            ['/admin/reports', Activity, 'Reports', 'Review sales, stock, verification, and purchasing data.'],
          ].map(([to, Icon, title, description]) => (
            <Link key={to} to={to} className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-teal-300 hover:bg-teal-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700">
              <Icon aria-hidden="true" size={19} className="text-teal-700" />
              <h3 className="mt-3 text-sm font-bold text-slate-900">{title}</h3>
              <p className="mt-1 text-xs leading-5 text-slate-600">{description}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
