import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import * as notificationApi from '../services/notificationService';

const SocketContext = createContext(null);

const socketBaseUrl = () => {
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';
  return apiBase.replace(/\/api\/v1\/?$/, '');
};

export function SocketProvider({ children }) {
  const { user, token } = useAuth();
  const [socket, setSocket] = useState(null);
  const [status, setStatus] = useState('disconnected');
  const [unreadCount, setUnreadCount] = useState(0);
  const [recent, setRecent] = useState([]);
  const [toasts, setToasts] = useState([]);
  const toastTimersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t._id !== id));
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!token || !user) return;
    try {
      const [listData, countData] = await Promise.all([
        notificationApi.listNotifications({ limit: 10, page: 1 }),
        notificationApi.getUnreadCount(),
      ]);
      setRecent(listData.items || []);
      setUnreadCount(countData.unreadCount || 0);
    } catch {
      // Quietly ignore background refresh errors
    }
  }, [token, user]);

  const markNotificationRead = useCallback(async (id) => {
    const data = await notificationApi.markRead(id);
    setRecent((prev) => prev.map((n) => (n._id === id ? data.notification : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    return data.notification;
  }, []);

  const markAllNotificationsRead = useCallback(async (shopId) => {
    await notificationApi.markAllRead(shopId);
    const now = new Date().toISOString();
    setRecent((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
    if (!shopId) setUnreadCount(0);
    else refreshNotifications();
  }, [refreshNotifications]);

  useEffect(() => {
    if (!token || !user) {
      setSocket((prev) => {
        if (prev) prev.disconnect();
        return null;
      });
      setStatus('disconnected');
      setRecent([]);
      setUnreadCount(0);
      setToasts([]);
      return;
    }

    refreshNotifications();

    const s = io(socketBaseUrl(), {
      auth: { token },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    setStatus('reconnecting');
    setSocket(s);

    s.on('connect', () => {
      setStatus('live');
      refreshNotifications();
    });

    s.on('disconnect', () => {
      setStatus('reconnecting');
    });

    s.on('connect_error', () => {
      setStatus('reconnecting');
    });

    s.on('notification:new', (notification) => {
      setRecent((prev) => {
        if (prev.some((x) => x._id === notification._id)) return prev;
        return [notification, ...prev].slice(0, 10);
      });
      setToasts((prev) => {
        if (prev.some((x) => x._id === notification._id)) return prev;
        return [notification, ...prev].slice(0, 4);
      });
      if (notification.severity !== 'critical') {
        const timer = setTimeout(() => {
          dismissToast(notification._id);
        }, 5000);
        toastTimersRef.current.set(notification._id, timer);
      }
    });

    s.on('notification:count', (payload) => {
      if (typeof payload?.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      }
    });

    return () => {
      s.disconnect();
      setSocket(null);
      setStatus('disconnected');
      for (const timer of toastTimersRef.current.values()) clearTimeout(timer);
      toastTimersRef.current.clear();
    };
  }, [token, user?._id, dismissToast, refreshNotifications]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        status,
        unreadCount,
        recent,
        toasts,
        dismissToast,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
          {toasts.map((toast) => (
            <div
              key={toast._id}
              className={`rounded-xl border p-3 shadow-lg backdrop-blur ${
                toast.severity === 'critical'
                  ? 'border-red-300 bg-red-50 text-red-950'
                  : toast.severity === 'warning'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-teal-200 bg-white text-slate-900'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide opacity-75">{toast.severity}</p>
                  <p className="text-sm font-semibold">{toast.title}</p>
                  <p className="mt-0.5 text-xs opacity-90">{toast.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast._id)}
                  className="rounded px-1.5 py-0.5 text-xs font-semibold hover:bg-black/10"
                  aria-label="Dismiss notification"
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </SocketContext.Provider>
  );
}

export const useSocket = () => useContext(SocketContext);

export const useSocketEvent = (event, handler) => {
  const ctx = useSocket();
  const socket = ctx?.socket;
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!socket || !event) return undefined;
    const listener = (...args) => handlerRef.current?.(...args);
    socket.on(event, listener);
    return () => socket.off(event, listener);
  }, [socket, event]);
};
