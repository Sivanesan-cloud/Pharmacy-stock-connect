import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';

export const adminError = (error, fallback = 'Something went wrong. Please try again.') =>
  error.response?.data?.message || fallback;

export function AdminHeading({ eyebrow, title, description, action }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-sm font-semibold text-teal-700">{eyebrow}</p>}
        <h1 className="page-title mt-1 text-3xl font-bold text-slate-900">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function AdminButton({ children, variant = 'primary', className = '', ...props }) {
  const styles = variant === 'primary'
    ? 'border-transparent bg-teal-700 text-white hover:bg-teal-800'
    : variant === 'danger'
      ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50';
  return (
    <button
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function AdminField({ label, className = '', ...props }) {
  return (
    <label className={`block text-sm font-semibold text-slate-700 ${className}`}>
      {label}
      <input
        className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900 shadow-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        {...props}
      />
    </label>
  );
}

export function AdminSelect({ label, className = '', children, ...props }) {
  return (
    <label className={`block text-sm font-semibold text-slate-700 ${className}`}>
      {label}
      <select
        className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900 shadow-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        {...props}
      >
        {children}
      </select>
    </label>
  );
}

export function AdminSearch({ value, onChange, onSubmit, placeholder = 'Search' }) {
  return (
    <form onSubmit={onSubmit} role="search" className="flex min-w-0 flex-1 gap-2">
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">{placeholder}</span>
        <Search aria-hidden="true" size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm shadow-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </label>
      <AdminButton type="submit">Search</AdminButton>
    </form>
  );
}

export function AdminAlert({ children, tone = 'error', onDismiss }) {
  if (!children) return null;
  const styles = tone === 'success'
    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : 'border-red-200 bg-red-50 text-red-800';
  return (
    <div className={`flex items-start justify-between gap-3 rounded-lg border p-3 text-sm ${styles}`} role={tone === 'success' ? 'status' : 'alert'}>
      <span>{children}</span>
      {onDismiss && <button type="button" className="rounded p-1 hover:bg-black/5" aria-label="Dismiss message" onClick={onDismiss}><X size={16} /></button>}
    </div>
  );
}

export function AdminStatus({ active }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

export function AdminTable({ columns, rows, rowKey = (row) => row._id, loading, emptyMessage = 'No records found.' }) {
  return (
    <div className="surface overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[42rem] text-left text-sm">
          <thead className="bg-slate-50/90">
            <tr>{columns.map((column) => <th key={column.key} className={`px-4 py-3.5 ${column.className || ''}`}>{column.label}</th>)}</tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-slate-500" role="status">Loading records…</td></tr>
            ) : rows.length ? rows.map((row) => (
              <tr key={rowKey(row)} className="border-t border-slate-100 align-middle hover:bg-slate-50/60">
                {columns.map((column) => <td key={column.key} className={`px-4 py-3.5 ${column.cellClassName || ''}`}>{column.render ? column.render(row) : row[column.key]}</td>)}
              </tr>
            )) : (
              <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-slate-500">{emptyMessage}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminPagination({ page, pages, total, onPageChange, disabled = false }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-slate-500">{total} {total === 1 ? 'record' : 'records'}</p>
      <div className="flex items-center gap-2">
        <AdminButton variant="secondary" type="button" disabled={disabled || page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft aria-hidden="true" size={16} /> Previous
        </AdminButton>
        <span className="min-w-24 text-center text-slate-600" aria-live="polite">Page {page} of {Math.max(1, pages)}</span>
        <AdminButton variant="secondary" type="button" disabled={disabled || page >= pages} onClick={() => onPageChange(page + 1)}>
          Next <ChevronRight aria-hidden="true" size={16} />
        </AdminButton>
      </div>
    </div>
  );
}

export function AdminDialog({ title, description, onClose, children, wide = false }) {
  const titleId = title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-title';
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/55 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className={`my-auto w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-7`}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <div><h2 id={titleId} className="text-xl font-bold text-slate-900">{title}</h2>{description && <p className="mt-1 text-sm leading-5 text-slate-600">{description}</p>}</div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700" aria-label="Close dialog"><X aria-hidden="true" size={18} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}
