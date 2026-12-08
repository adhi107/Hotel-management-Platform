import React, { useEffect, useRef, useState } from 'react';
import { PackageCheck, Printer, UtensilsCrossed } from 'lucide-react';
import api from '../../services/api';
import { StatusBadge } from '../../components/StatusBadge';
import { formatAmount } from '../../utils/currency';
import { OrderBill, useOrderBill } from './OrderBill';

interface GuestOrder {
  id: string;
  number: string;
  pickup_name: string;
  branch: string;
  total: number;
  table_number?: string;
  guests?: number;
  status: string;
  items: Array<{ name: string; quantity: number }>;
}

const orderCardClass = 'grid gap-3 rounded-xl border border-aura-border bg-aura-bg p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center';
const orderActionsClass = 'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-aura-border pt-2.5 sm:justify-end sm:border-0 sm:pt-0';

export const GuestOrderOverview: React.FC<{ currency: string }> = ({ currency }) => {
  const [parcels, setParcels] = useState<GuestOrder[]>([]);
  const [approvedParcels, setApprovedParcels] = useState<GuestOrder[]>([]);
  const [showApproved, setShowApproved] = useState(false);
  const { bill, openingBill, billError, openBill, closeBill } = useOrderBill();
  const [tableBillId, setTableBillId] = useState<string | null>(null);
  const printedTables = useRef(new Set<string>());
  const [tableOrders, setTableOrders] = useState<GuestOrder[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [parcelError, setParcelError] = useState(false);
  const [tableError, setTableError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const approved = useRef(new Set<string>());

  useEffect(() => {
    const abort = new AbortController();
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      const [parcelResult, tableResult, approvedResult] = await Promise.allSettled([
        api.get('/guest-ordering/parcels', { signal: abort.signal }),
        api.get('/guest-ordering/table-orders', { signal: abort.signal }),
        api.get('/guest-ordering/parcels', { params: { state: 'approved' }, signal: abort.signal }),
      ]);
      pending = false;
      if (abort.signal.aborted) return;
      if (parcelResult.status === 'fulfilled') {
        const incoming: GuestOrder[] = parcelResult.value.data.data;
        setParcels(incoming.filter(item => !approved.current.has(item.id)));
      }
      if (approvedResult.status === 'fulfilled') {
        const incoming: GuestOrder[] = approvedResult.value.data.data;
        setApprovedParcels(current => [
          ...current.filter(item => approved.current.has(item.id) && !incoming.some(remote => remote.id === item.id)),
          ...incoming,
        ].slice(0, 20));
      }
      if (tableResult.status === 'fulfilled') {
        const incoming: GuestOrder[] = tableResult.value.data.data;
        setTableOrders(incoming.filter(item => !printedTables.current.has(item.id)));
      }
      setParcelError(parcelResult.status === 'rejected');
      setTableError(tableResult.status === 'rejected');
      setLoading(false);
    };
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { abort.abort(); window.clearInterval(timer); };
  }, []);

  const approve = async (parcel: GuestOrder) => {
    setBusy(parcel.id);
    setError(false);
    setMessage('');
    try {
      await api.post(`/guest-ordering/parcels/${encodeURIComponent(parcel.id)}/approve`);
      approved.current.add(parcel.id);
      setParcels(current => current.filter(item => item.id !== parcel.id));
      setApprovedParcels(current => [{ ...parcel, status: 'accepted' }, ...current.filter(item => item.id !== parcel.id)].slice(0, 20));
      setShowApproved(true);
      setMessage(`Parcel ${parcel.number} sent to the kitchen.`);
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  };

  const printTableBill = async (order: GuestOrder) => {
    setTableBillId(order.id);
    await openBill(order.id, `/guest-ordering/table-orders/${encodeURIComponent(order.id)}/bill`);
  };

  const confirmTablePrinted = async (id: string) => {
    try {
      await api.post(`/guest-ordering/table-orders/${encodeURIComponent(id)}/printed`);
      printedTables.current.add(id);
      setTableOrders(items => items.filter(item => item.id !== id));
      return true;
    } catch {
      return false;
    }
  };

  return (
    <div className="space-y-3">
      <section className="glass-card rounded-2xl p-4 sm:p-5 space-y-3" aria-label="Parcel approvals">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <PackageCheck size={20} className="shrink-0 text-aura-accent" aria-hidden="true" />
          Parcels awaiting approval
        </h2>
        {message && <p className="text-sm text-aura-emerald" role="status">{message}</p>}
        {error && <p className="alert-danger" role="alert">The parcel could not be accepted. Check whether it is still awaiting approval.</p>}
        {parcelError && <p className="alert-danger" role="alert">Parcel requests could not be refreshed.</p>}
        {!parcels.length && !message && !parcelError && (
          <p className="text-sm text-aura-muted">{loading ? 'Loading parcels…' : 'No parcels awaiting approval.'}</p>
        )}
        {parcels.map(parcel => (
          <article className={orderCardClass} key={parcel.id}>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-bold break-words">{parcel.pickup_name}</h3>
              <p className="text-xs text-aura-muted break-words">{parcel.number} · {parcel.branch}</p>
              <p className="text-xs leading-relaxed break-words">{parcel.items.map(item => `${item.quantity} × ${item.name}`).join(', ')}</p>
            </div>
            <div className={orderActionsClass}>
              <strong className="text-sm whitespace-nowrap">{formatAmount(parcel.total, currency)}</strong>
              <button type="button" className="btn-primary min-h-11" disabled={busy !== null} onClick={() => void approve(parcel)}>
                {busy === parcel.id ? 'Accepting…' : 'Accept parcel'}
              </button>
            </div>
          </article>
        ))}
        {approvedParcels.length > 0 && (
          <div className="border-t border-aura-border pt-2">
            <button type="button" className="btn-ghost min-h-10" aria-expanded={showApproved}
              onClick={() => setShowApproved(open => !open)}>Approved parcels</button>
            {showApproved && (
              <ul className="divide-y divide-aura-border" aria-label="Approved parcels">
                {approvedParcels.map(parcel => (
                  <li key={parcel.id} className="grid gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold break-words">{parcel.pickup_name}</p>
                      <p className="text-xs text-aura-muted">{parcel.number} · {formatAmount(parcel.total, currency)}</p>
                    </div>
                    <button type="button" className="btn-secondary min-h-11 justify-self-start sm:justify-self-end" disabled={openingBill !== null}
                      onClick={() => {
                        setTableBillId(null);
                        void openBill(parcel.id, `/guest-ordering/parcels/${encodeURIComponent(parcel.id)}/bill`);
                      }}>
                      <Printer size={16} aria-hidden="true" />
                      {openingBill === parcel.id ? 'Opening…' : 'Print bill'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {billError && <p className="alert-danger" role="alert">Couldn’t open the bill. Try again.</p>}
      {bill && <OrderBill bill={bill} onClose={closeBill}
        confirmPrinted={tableBillId ? () => confirmTablePrinted(tableBillId) : undefined} />}

      <section className="glass-card rounded-2xl p-4 sm:p-5 space-y-3" aria-label="Table orders">
        <h2 className="flex items-center gap-2 text-base font-bold"><UtensilsCrossed size={20} className="shrink-0 text-aura-accent" aria-hidden="true" /> Table orders</h2>
        {tableError && <p className="alert-danger" role="alert">Table orders could not be refreshed.</p>}
        {!tableOrders.length && !tableError && (
          <p className="text-sm text-aura-muted">{loading ? 'Loading table orders…' : 'No table orders booked yet.'}</p>
        )}
        {tableOrders.map(order => (
          <article className={orderCardClass} key={order.id}>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-bold break-words">Table {order.table_number}{order.guests ? ` · ${order.guests} ${order.guests === 1 ? 'guest' : 'guests'}` : ''}</h3>
              <p className="text-xs text-aura-muted break-words">{order.number} · {order.branch}</p>
              <p className="text-xs leading-relaxed break-words">{order.items.map(item => `${item.quantity} × ${item.name}`).join(', ')}</p>
            </div>
            <div className={orderActionsClass}>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <strong className="text-sm whitespace-nowrap">{formatAmount(order.total, currency)}</strong>
                <StatusBadge status={order.status} />
              </div>
              {order.status === 'completed' && (
                <button type="button" className="btn-secondary min-h-11 shrink-0" disabled={openingBill !== null} onClick={() => void printTableBill(order)}>
                  <Printer size={16} aria-hidden="true" /> {openingBill === order.id ? 'Opening…' : 'Print bill'}
                </button>
              )}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
};
