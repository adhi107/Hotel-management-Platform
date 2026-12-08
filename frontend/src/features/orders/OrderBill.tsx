import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Pencil, Printer, X } from 'lucide-react';
import { formatAmount, getCurrencySymbol } from '../../utils/currency';
import { formatOrderDateTime } from '../../utils/orderDateTime';
import { billPaperSizes } from '../../utils/billing';
import { useAuthStore } from '../../stores/authStore';
import type { BillCharge, BillTemplate } from '../../types';
import api from '../../services/api';
import { BillChargeFields, toBillCharges, toChargeDrafts } from './BillChargeFields';

export interface OrderBillData {
  id: string;
  restaurant: string;
  branch?: string | null;
  branch_address?: string | null;
  currency: string;
  number: string;
  pickup_name?: string | null;
  customer_name?: string | null;
  order_type?: string;
  table_number?: string | null;
  created_at?: string | null;
  approved_at?: string | null;
  printable: boolean;
  items: Array<{ name: string; quantity: number; unit_price: number; total: number }>;
  subtotal: number;
  tax: number;
  tax_percent?: number | null;
  charges?: BillCharge[];
  charges_editable?: boolean;
  paper_size?: BillTemplate['paper_size'];
  discount: number;
  total: number;
  paid: number;
}

const BillContents: React.FC<{ bill: OrderBillData; compact?: boolean }> = ({ bill, compact = false }) => {
  const symbol = getCurrencySymbol(bill.currency);
  const money = (amount: number) => formatAmount(amount, symbol);
  const balance = Math.max(0, Math.round((bill.total - bill.paid) * 100) / 100);

  return (
    <article className="parcel-bill">
      <header>
        <h3>{bill.restaurant}</h3>
        {bill.branch && <p>{bill.branch}</p>}
        {bill.branch_address && <p>{bill.branch_address}</p>}
      </header>
      <dl>
        <div><dt>Bill</dt><dd>{bill.number}</dd></div>
        <div><dt>{bill.pickup_name ? 'Pickup name' : 'Customer'}</dt><dd>{bill.pickup_name || bill.customer_name || 'Walk-in'}</dd></div>
        {bill.table_number && <div><dt>Table</dt><dd>{bill.table_number}</dd></div>}
        <div><dt>Ordered</dt><dd>{formatOrderDateTime(bill.created_at)}</dd></div>
        {bill.approved_at && <div><dt>Approved</dt><dd>{formatOrderDateTime(bill.approved_at)}</dd></div>}
      </dl>
      <table>
        <thead><tr>
          <th scope="col">Item</th>
          {!compact && <><th scope="col">Qty</th><th scope="col">Price</th></>}
          <th scope="col">Amount</th>
        </tr></thead>
        <tbody>
          {bill.items.map((item, index) => (
            <tr key={item.name + ':' + index}>
              <th scope="row">
                {item.name}
                {compact && <span className="parcel-bill__item-price">{item.quantity} × {money(item.unit_price)}</span>}
              </th>
              {!compact && <><td>{item.quantity}</td><td>{money(item.unit_price)}</td></>}
              <td>{money(item.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl>
        <div><dt>Subtotal</dt><dd>{money(bill.subtotal)}</dd></div>
        {bill.discount > 0 && <div><dt>Discount</dt><dd>−{money(bill.discount)}</dd></div>}
        <div><dt>Tax{bill.tax_percent != null ? ` (${bill.tax_percent}%)` : ''}</dt><dd>{money(bill.tax)}</dd></div>
        {bill.charges?.map((charge, index) => (
          <div key={index}><dt>{charge.name}</dt><dd>{money(charge.amount)}</dd></div>
        ))}
        <div className="parcel-bill__total"><dt>Total</dt><dd>{money(bill.total)}</dd></div>
        {bill.paid > 0 && <div><dt>Paid</dt><dd>{money(bill.paid)}</dd></div>}
        {balance > 0 && <div><dt>Amount due</dt><dd>{money(balance)}</dd></div>}
      </dl>
    </article>
  );
};

export function useOrderBill() {
  const [bill, setBill] = useState<OrderBillData | null>(null);
  const [openingBill, setOpeningBill] = useState<string | null>(null);
  const [billError, setBillError] = useState(false);
  const controller = useRef<AbortController>();

  useEffect(() => () => controller.current?.abort(), []);

  const openBill = async (id: string, url: string) => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setOpeningBill(id);
    setBillError(false);
    try {
      const response = await api.get(url, { signal: request.signal });
      if (!request.signal.aborted) setBill(response.data.data);
    } catch {
      if (!request.signal.aborted) setBillError(true);
    } finally {
      if (!request.signal.aborted) setOpeningBill(null);
    }
  };

  return { bill, openingBill, billError, openBill, closeBill: () => setBill(null) };
}

interface OrderBillProps {
  bill: OrderBillData;
  onClose: () => void;
  onExport?: () => void;
  confirmPrinted?: () => Promise<boolean>;
}

export const OrderBill: React.FC<OrderBillProps> = ({ bill: originalBill, onClose, onExport, confirmPrinted }) => {
  const canEdit = useAuthStore(state => state.user?.role === 'organization_owner');
  const [revisedBill, setRevisedBill] = useState<OrderBillData | null>(null);
  const bill = revisedBill ?? originalBill;
  const [paper, setPaper] = useState<BillTemplate['paper_size']>(bill.paper_size ?? 'a4');
  const [chargeDrafts, setChargeDrafts] = useState(() => toChargeDrafts(bill.charges ?? []));
  const [editing, setEditing] = useState(false);
  const [chargeError, setChargeError] = useState('');
  const compact = paper !== 'a4';
  const [printStarted, setPrintStarted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmationError, setConfirmationError] = useState(false);
  const saveCharges = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setChargeError('');
    try {
      const res = await api.patch(`/pos/orders/${encodeURIComponent(bill.id)}/bill/charges`, {
        charges: toBillCharges(chargeDrafts),
      });
      setRevisedBill(res.data.data);
      setEditing(false);
      setPrintStarted(false);
    } catch (error: any) {
      setChargeError(error.response?.data?.detail?.message || 'Couldn’t save charges. Check the amounts and try again.');
    } finally {
      setSaving(false);
    }
  };
  const onPrint = () => {
    window.print();
    setPrintStarted(true);
  };
  const markPrinted = async () => {
    if (!confirmPrinted || saving) return;
    setSaving(true);
    setConfirmationError(false);
    try {
      if (await confirmPrinted()) onClose();
      else setConfirmationError(true);
    } finally {
      setSaving(false);
    }
  };

  const modal = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const paperId = useId();

  useEffect(() => {
    const element = modal.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  return (
    <>
      <dialog ref={modal} aria-labelledby={heading} className="workspace-tool-dialog bill-dialog"
        onCancel={event => { event.preventDefault(); onClose(); }}
        onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        <div className="workspace-tool-dialog__layout">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-aura-border px-4 py-1.5">
            <h2 id={heading} className="text-lg font-bold">{bill.pickup_name ? 'Parcel bill' : 'Order details'}</h2>
            <button type="button" className="btn-ghost min-h-11 min-w-11 justify-center" aria-label="Close bill" onClick={onClose}>
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="min-h-0 overflow-y-auto px-4 py-3 sm:px-6">
            {editing ? (
              <form onSubmit={saveCharges} className="space-y-4">
                <h3 className="text-sm font-bold">Extra charges</h3>
                <BillChargeFields charges={chargeDrafts} onChange={setChargeDrafts} currency={getCurrencySymbol(bill.currency)} />
                {chargeError && <p role="alert" className="text-sm text-aura-rose">{chargeError}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" className="btn-secondary min-h-11" disabled={saving} onClick={() => setEditing(false)}>Cancel</button>
                  <button type="submit" className="btn-primary min-h-11" disabled={saving}>{saving ? 'Saving…' : 'Save charges'}</button>
                </div>
              </form>
            ) : (
              <div className="parcel-bill-preview" data-paper={paper}>
                <BillContents bill={bill} compact={compact} />
              </div>
            )}
          </div>
          {!editing && <footer className="bill-dialog__toolbar border-t border-aura-border bg-aura-card px-3 py-2">
            {confirmationError && <p className="text-xs text-aura-rose" role="alert">Couldn’t mark the bill printed. Try again.</p>}
            {!bill.printable && <p className="text-xs text-aura-muted">The bill can be printed after approval.</p>}
            <div className="bill-dialog__actions">
              {canEdit && bill.charges_editable && (
                <button type="button" className="btn-secondary min-h-11" onClick={() => {
                  setChargeDrafts(toChargeDrafts(bill.charges ?? []));
                  setChargeError('');
                  setEditing(true);
                }}>
                  <Pencil size={16} aria-hidden="true" /> Edit charges
                </button>
              )}
              {onExport && <button type="button" className="btn-secondary min-h-11" onClick={onExport}>
                <Download size={17} aria-hidden="true" /> CSV
              </button>}
              {bill.printable && (
                <div className="bill-dialog__print">
                  <label htmlFor={paperId} className="sr-only">Printer paper</label>
                  <select id={paperId} className="input-base min-h-11" value={paper}
                    onChange={event => setPaper(event.target.value as BillTemplate['paper_size'])}>
                    {Object.entries(billPaperSizes).map(([size, label]) => <option value={size} key={size}>{label}</option>)}
                  </select>
                  <button type="button" className={confirmPrinted && printStarted ? 'btn-secondary min-h-11' : 'btn-primary min-h-11'}
                    onClick={onPrint} disabled={saving}>
                    <Printer size={17} aria-hidden="true" /> Print
                  </button>
                </div>
              )}
              {confirmPrinted && printStarted && (
                <button type="button" className="btn-primary min-h-11" onClick={() => void markPrinted()} disabled={saving}>
                  {saving ? 'Saving…' : 'Mark printed'}
                </button>
              )}
            </div>
          </footer>}
        </div>
      </dialog>
      {bill.printable && createPortal(
        <div className="parcel-bill-print-sheet" data-paper={paper}><BillContents bill={bill} compact={compact} /></div>,
        document.body,
      )}
    </>
  );
};
