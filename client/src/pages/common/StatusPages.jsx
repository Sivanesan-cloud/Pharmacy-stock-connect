import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const Unauthorized=()=> {
  const { user } = useAuth();
  const dashboard = user ? `/${user.role === 'super_admin' ? 'admin' : user.role}/dashboard` : '/login';
  return <main className="mx-auto grid min-h-[60vh] max-w-xl place-items-center px-5 py-12 text-center"><section className="surface w-full p-8"><span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-100 text-amber-800"><ShieldAlert aria-hidden="true" size={24}/></span><h1 className="mt-4 text-2xl font-bold text-slate-900">Access not available</h1><p className="mt-2 text-sm leading-6 text-slate-600">Your account does not have permission to open this page. If you think this is a mistake, contact your administrator.</p><Link to={dashboard} className="mt-6 inline-flex rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2">Return to my workspace</Link></section></main>;
};
export const NotFound=()=> <div className="p-8"><h1 className="text-2xl font-bold">Page not found</h1></div>;
