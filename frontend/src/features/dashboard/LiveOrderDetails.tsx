import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { Pagination } from '../../components/Pagination';
import { StatusBadge } from '../../components/StatusBadge';
import api from '../../services/api';
import { formatAmount } from '../../utils/currency';
import { formatOrderDateTime } from '../../utils/orderDateTime';

export const livePeriods = { all: 'All dates', today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days' } as const;
export type LivePeriod = keyof typeof livePeriods;
export const orderTypeLabels: Record<string, string> = {
  dine_in: 'Dine in', takeaway: 'Parcel', quick_sale: 'Counter sale', delivery: 'Delivery', qr_order: 'QR order', unknown: 'Unknown',
};
const paymentLabels: Record<string, string> = { cash: 'Cash', card: 'Card', upi: 'UPI', khata: 'Khata' };
export function paymentLabel(method: string) {
  return paymentLabels[method.toLowerCase()] || method.replace(/_/g, ' ');
}

export type LiveMetric = 'revenue' | 'profit' | 'active' | 'average' | 'orders' | 'finished' | 'cancelled'
  | 'customers' | 'on_time' | 'late' | 'items' | 'payments' | 'types';
export interface LiveDetailSelection {
  metric: LiveMetric;
  title: string;
  payment?: string;
  orderType?: string;
  item?: string;
  hour?: number;
}

interface DetailData {
  orders: Array<{
    id: string;
    order_number: string;
    order_type: string;
    customer_name?: string;
    table_number?: string;
    status: string;
    created_at: string;
    amount: number;
    guests: number;
  }>;
  total: number;
  amount: number;
  customers: number;
  items: { name: string; qty: number }[];
  payments: Record<string, number>;
  order_types: Record<string, number>;
  expenses: { id: string; title: string; date?: string; amount: number }[];
}

const emptyFilters = { from_date: '', to_date: '', search: '', status: '', order_type: '', min_amount: '', max_amount: '', sort: 'newest' };
const pageSize = 10;

interface Props {
  selection: LiveDetailSelection;
  period: LivePeriod;
  currency: string;
  branchId: string | null;
  onClose: () => void;
  onOrder: (id: string) => void;
  onSelect: (selection: LiveDetailSelection) => void;
  billError: boolean;
}

export const LiveOrderDetails: React.FC<Props> = ({ selection, period, currency, branchId, onClose, onOrder, onSelect, billError }) => {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<DetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const payment = selection.metric === 'payments';
  const subset = Boolean(filters.search || filters.status || filters.order_type || filters.min_amount || filters.max_amount);
  const statusOptions = ['new', 'pending_approval', 'confirmed', 'accepted', 'preparing', 'cooking', 'ready', 'completed', 'cancelled'];
  const money = (value: number) => formatAmount(value, currency);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    setError('');
    setLoading(true);
    const activeFilters = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''));
    api.get('/reports/live-ops/orders', {
      signal: abort.signal,
      params: {
        ...activeFilters, metric: selection.metric, period, page, page_size: pageSize,
        payment: selection.payment, order_type: selection.orderType || activeFilters.order_type,
        item: selection.item, hour: selection.hour,
      },
    }).then(response => {
      if (!abort.signal.aborted) setData(response.data.data);
    }).catch(problem => {
      if (!abort.signal.aborted) setError(problem.response?.data?.detail?.message || 'Couldn’t load these orders.');
    }).finally(() => {
      if (!abort.signal.aborted) setLoading(false);
    });
    return () => abort.abort();
  }, [selection, period, branchId, filters, page, retry]);

  const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setFilters(draft);
  };
  const field = (key: keyof typeof draft, value: string) => setDraft(previous => ({ ...previous, [key]: value }));

  return (
    <dialog ref={dialog} className="workspace-tool-dialog live-detail-dialog" aria-labelledby={id}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="workspace-tool-dialog__layout">
        <header className="flex items-center justify-between gap-2 border-b border-aura-border px-4 py-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold break-words" id={id}>{selection.title}</h2>
            <p className="text-xs text-aura-muted">
              {filters.from_date || filters.to_date ? 'Custom dates' : livePeriods[period]}
              {selection.hour !== undefined ? ' · IST' : ''}
            </p>
          </div>
          <button type="button" aria-label="Close order list" className="btn-ghost min-h-11 min-w-11 justify-center" onClick={onClose}>
            <X size={19} aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <form onSubmit={applyFilters} aria-label="Filter orders" className="grid grid-cols-2 gap-2.5 border-b border-aura-border p-3 sm:grid-cols-4">
            <label className="live-detail-field">From date <input className="input-base min-h-10" type="date" value={draft.from_date}
              max={draft.to_date || undefined} onChange={event => field('from_date', event.target.value)} /></label>
            <label className="live-detail-field">To date <input className="input-base min-h-10" type="date" value={draft.to_date}
              min={draft.from_date || undefined} onChange={event => field('to_date', event.target.value)} /></label>
            <label className="live-detail-field">Min amount <input className="input-base min-h-10" type="number" inputMode="decimal" min="0"
              step="0.01" max={draft.max_amount || undefined} value={draft.min_amount} onChange={event => field('min_amount', event.target.value)} /></label>
            <label className="live-detail-field">Max amount <input className="input-base min-h-10" type="number" inputMode="decimal"
              step="0.01" min={draft.min_amount || '0'} value={draft.max_amount} onChange={event => field('max_amount', event.target.value)} /></label>
            <label className="live-detail-field">Sort by <select className="input-base min-h-10" value={draft.sort} onChange={event => field('sort', event.target.value)}>
              <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
              <option value="amount_high">Highest amount</option><option value="amount_low">Lowest amount</option>
            </select></label>
            <label className="live-detail-field">Status <select className="input-base min-h-10" value={draft.status} onChange={event => field('status', event.target.value)}>
              <option value="">All statuses</option>
              {statusOptions.map(status => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}
            </select></label>
            {!selection.orderType && (
              <label className="live-detail-field">Order type <select className="input-base min-h-10" value={draft.order_type} onChange={event => field('order_type', event.target.value)}>
                <option value="">All types</option>
                {Object.entries(orderTypeLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
              </select></label>
            )}
            <label className="live-detail-field">Find an order <input className="input-base min-h-10" type="search" value={draft.search}
              maxLength={120} placeholder="Search" onChange={event => field('search', event.target.value)} /></label>
            <div className="col-span-2 flex flex-wrap justify-end gap-2 sm:col-span-4">
              <button type="button" className="btn-ghost min-h-10" onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); }}>Reset</button>
              <button type="submit" className="btn-primary min-h-10">Apply filters</button>
            </div>
          </form>
          {billError && <p className="p-3 text-sm text-aura-rose" role="alert">Couldn’t open the bill. Try again.</p>}
          {loading ? <p role="status" className="p-5 text-sm text-aura-muted">Loading orders…</p> : error ? (
            <div className="space-y-2 p-4">
              <p role="alert" className="text-sm text-aura-rose">{error}</p>
              <button type="button" className="btn-secondary min-h-10" onClick={() => setRetry(value => value + 1)}>Retry</button>
            </div>
          ) : data && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-aura-border px-3 py-2.5 text-sm">
                <strong>{data.total} {data.total === 1 ? 'order' : 'orders'}</strong>
                {selection.metric === 'customers' ? <span>{data.customers} guests served</span>
                  : selection.metric === 'average' ? <span>Average {money(data.amount / Math.max(data.total, 1))}</span>
                  : <span>{payment ? 'Payments' : 'Order value'} {money(data.amount)}</span>}
              </div>
              {selection.metric === 'profit' && (() => {
                const expenses = data.expenses.reduce((sum, expense) => sum + expense.amount, 0);
                return (
                  <div className="border-b border-aura-border p-3 text-sm">
                    {!subset && <p className="font-bold">Profit {money(data.amount - expenses)}</p>}
                    <details className="mt-1">
                      <summary className="cursor-pointer">Recorded expenses {money(expenses)}</summary>
                      {data.expenses.map(expense => <p key={expense.id}>{expense.title} · {money(expense.amount)}</p>)}
                    </details>
                  </div>
                );
              })()}
              {!selection.item && data.items.length > 0 && (
                <ul className="grid gap-x-3 border-b border-aura-border p-3 sm:grid-cols-2">
                  {data.items.slice(0, 10).map(item => (
                    <li key={item.name}><button type="button" className="live-breakdown-row min-h-10"
                      onClick={() => { setPage(1); onSelect({ metric: 'items', title: item.name, item: item.name }); }}>
                      <span>{item.name}</span><strong>{item.qty} sold</strong>
                    </button></li>
                  ))}
                </ul>
              )}
              {!selection.payment && Object.keys(data.payments).length > 0 && (
                <div className="border-b border-aura-border p-3">
                  {Object.entries(data.payments).map(([method, amount]) => (
                    <button type="button" className="live-breakdown-row min-h-10" key={method}
                      onClick={() => { setPage(1); onSelect({ metric: 'payments', title: `${paymentLabel(method)} orders`, payment: method }); }}>
                      <span>{paymentLabel(method)}</span><strong>{money(amount)}</strong>
                    </button>
                  ))}
                </div>
              )}
              {!selection.orderType && Object.keys(data.order_types).length > 0 && (
                <div className="border-b border-aura-border p-3">
                  {Object.entries(data.order_types).map(([type, count]) => (
                    <button type="button" className="live-breakdown-row min-h-10" key={type}
                      onClick={() => { setPage(1); onSelect({ metric: 'types', title: `${orderTypeLabels[type] || type} orders`, orderType: type }); }}>
                      <span>{orderTypeLabels[type] || type}</span><strong>{count}</strong>
                    </button>
                  ))}
                </div>
              )}
              {data.orders.length ? (
                <ul>
                  {data.orders.map(order => (
                    <li key={order.id} className="border-b border-aura-border">
                      <button type="button" className="live-breakdown-row min-h-14 px-3 py-2 text-left"
                        aria-label={`View order ${order.order_number}`} onClick={() => onOrder(order.id)}>
                        <span className="min-w-0">
                          <strong className="block">#{order.order_number}</strong>
                          <span className="block text-xs text-aura-muted">{orderTypeLabels[order.order_type] || order.order_type}
                            {order.table_number ? ` · Table ${order.table_number}` : ''}
                            {selection.metric === 'customers' ? ` · ${order.guests} guests` : ''}</span>
                          <time className="block text-xs text-aura-muted" dateTime={order.created_at}>{formatOrderDateTime(order.created_at)}</time>
                        </span>
                        <span className="ml-auto text-right"><strong className="block">{money(order.amount)}</strong><StatusBadge status={order.status} /></span>
                        <ChevronRight size={16} aria-hidden="true" className="shrink-0" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="p-5 text-center text-sm text-aura-muted">No matching orders</p>}
              {data.total > pageSize && (
                <div className="p-3">
                  <Pagination currentPage={page} pageSize={pageSize} totalItems={data.total} itemLabel="orders"
                    onPageChange={next => { setPage(next); }} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
};
