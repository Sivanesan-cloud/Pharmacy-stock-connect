import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

const destinationFor = (notification, role) => {
  const prefix = role === 'super_admin' ? 'admin' : role;
  const canSeeStock = role === 'owner' || role === 'employee';
  const verifId = notification.data?.verificationId;

  switch (notification.type) {
    case 'LOW_STOCK':
    case 'LOW_STOCK_RESOLVED':
      return canSeeStock ? `/${prefix}/low-stock` : '/notifications';
    case 'EXPIRY_SOON':
    case 'EXPIRED':
      return canSeeStock ? `/${prefix}/expiring` : '/notifications';
    case 'VERIFICATION_PENDING_APPROVAL':
      if (role === 'owner') return verifId ? `/owner/verifications/${verifId}` : '/owner/verifications';
      return '/notifications';
    case 'VERIFICATION_DUE':
      return canSeeStock ? `/${prefix}/verification` : '/notifications';
    case 'VERIFICATION_APPROVED':
    case 'VERIFICATION_REJECTED':
      if (canSeeStock) return verifId ? `/${prefix}/verification/${verifId}` : `/${prefix}/verification`;
      return '/notifications';
    case 'PURCHASE_REQUEST_APPROVED':
    case 'PURCHASE_REQUEST_CANCELLED':
      return role === 'agent' && notification.data?.purchaseRequestId
        ? `/agent/requests/${notification.data.purchaseRequestId}`
        : '/agent/requests';
    case 'QUOTATION_SUBMITTED':
      return role === 'owner' && notification.data?.purchaseRequestId
        ? `/owner/purchase-requests/${notification.data.purchaseRequestId}`
        : '/owner/purchase-requests';
    case 'QUOTATION_ACCEPTED':
    case 'QUOTATION_REJECTED':
      return role === 'agent' ? '/agent/quotations' : '/notifications';
    case 'ORDER_PLACED':
    case 'ORDER_CANCELLED':
    case 'ORDER_CLOSED':
      return role === 'distributor' && notification.data?.orderId
        ? `/distributor/orders/${notification.data.orderId}`
        : '/distributor/orders';
    case 'SHIPMENT_DISPATCHED':
    case 'RECEIPT_PENDING_CONFIRMATION':
    case 'RECEIPT_CONFIRMED':
    case 'RECEIPT_REJECTED':
      return canSeeStock && notification.data?.orderId
        ? `/${prefix}/orders/${notification.data.orderId}`
        : '/notifications';
    default:
      return '/notifications';
  }
};

export default function NotificationBell() {
  const { user } = useAuth();
  const { unreadCount, recent, markNotificationRead, markAllNotificationsRead } = useSocket();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const handleClickItem = async (notification) => {
    setOpen(false);
    if (!notification.readAt) {
      try {
        await markNotificationRead(notification._id);
      } catch {
        // Ignore read error and still navigate
      }
    }
    navigate(destinationFor(notification, user.role));
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 shadow-sm transition hover:border-teal-700 hover:text-teal-800"
        aria-label="Notifications"
        aria-expanded={open}
      >
        <Bell aria-hidden="true" size={18} />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="text-sm font-bold text-slate-900">Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllNotificationsRead()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900"
              >
                <CheckCheck size={14} />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {recent.length ? (
              recent.map((n) => (
                <button
                  type="button"
                  key={n._id}
                  onClick={() => handleClickItem(n)}
                  className={`block w-full px-4 py-3 text-left transition hover:bg-slate-50 ${
                    n.readAt ? 'opacity-70' : 'bg-teal-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{n.title}</span>
                    {!n.readAt && <span className="h-2 w-2 shrink-0 rounded-full bg-teal-600" />}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{n.message}</p>
                </button>
              ))
            ) : (
              <p className="px-4 py-8 text-center text-xs text-slate-500">No notifications yet.</p>
            )}
          </div>

          <div className="border-t border-slate-100 px-4 py-2.5 text-center">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-teal-700 hover:text-teal-900"
            >
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
