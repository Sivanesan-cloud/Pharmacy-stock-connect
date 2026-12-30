import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);
const SESSION_EXPIRED_EVENT = 'pharmastock:session-expired';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');

  const clearSession = useCallback((notice = '') => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setSessionNotice(notice);
  }, []);

  useEffect(() => {
    const handleExpired = () => clearSession('Your session expired. Sign in again to continue.');
    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpired);
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    const restore = async () => {
      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const { data } = await api.get('/auth/me');
        if (active) setUser(data.data.user);
      } catch (error) {
        if (!active) return;
        clearSession(error.response?.status === 401
          ? 'Your session expired. Sign in again to continue.'
          : 'We could not restore your session. Sign in again to continue.');
      } finally {
        if (active) setLoading(false);
      }
    };

    restore();
    return () => { active = false; };
  }, [token, clearSession]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    const nextToken = data.data.token;
    const nextUser = data.data.user;
    localStorage.setItem('token', nextToken);
    localStorage.setItem('user', JSON.stringify(nextUser));
    setSessionNotice('');
    setUser(nextUser);
    setToken(nextToken);
    return nextUser;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearSession();
    }
  };

  const changePassword = async (currentPassword, newPassword) => {
    const { data } = await api.patch('/auth/change-password', { currentPassword, newPassword });
    const nextToken = data.data.token;
    localStorage.setItem('token', nextToken);
    setToken(nextToken);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, sessionNotice, login, logout, changePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
