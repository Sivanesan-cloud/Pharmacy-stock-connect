import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute() {
  const { user, loading, sessionNotice } = useAuth();
  if (loading) return <main className="grid min-h-screen place-items-center p-8"><p role="status">Restoring your session…</p></main>;
  return user
    ? <Outlet />
    : <Navigate to="/login" state={sessionNotice ? { notice: sessionNotice } : undefined} replace />;
}
