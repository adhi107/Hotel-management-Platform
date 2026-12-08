import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, Banknote, BookOpen, Calendar, CheckCircle2, Clock, CreditCard, History, QrCode, Receipt } from 'lucide-react';
import type { ActiveTab } from '../../components/Sidebar';
import api from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { formatAmount, getCurrencySymbol } from '../../utils/currency';
import { CashDifference, DayCloseHistory, formatBusinessDate } from './DayCloseHistory';

interface DayCloseViewProps {
  onNavigate?: (tab: ActiveTab) => void;
}

interface DaySummary {
  business_date: string;
  expected_cash: number;
  cash_sales: number;
  upi_sales: number;
  card_sales: number;
  khata_sales: number;
}

const paymentCards = [
  { key: 'cash_sales', title: 'Cash Sales', icon: Banknote, color: 'text-aura-accent', tab: 'orders', link: 'View cash orders' },
  { key: 'upi_sales', title: 'UPI Sales', icon: QrCode, color: 'text-blue-600 dark:text-blue-400', tab: 'orders', link: 'View UPI orders' },
  { key: 'card_sales', title: 'Card Sales', icon: CreditCard, color: 'text-violet-600 dark:text-violet-400', tab: 'orders', link: 'View card orders' },
  { key: 'khata_sales', title: 'Khata (Credit)', icon: BookOpen, color: 'text-amber-600 dark:text-amber-400', tab: 'crm-khata', link: 'Open customer tabs' },
] as const;
const openingFloat = 2000;

export function DayCloseView({ onNavigate }: DayCloseViewProps) {
  const tenant = useAuthStore((state) => state.tenant);
  const currency = getCurrencySymbol(tenant?.config?.currency_symbol);
  const [view, setView] = useState<'today' | 'history'>('today');
  const [summary, setSummary] = useState<DaySummary | null>(null);
  const [actualCashCounted, setActualCashCounted] = useState('');
  const [openingCashFloat, setOpeningCashFloat] = useState(String(openingFloat));
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedDate, setSavedDate] = useState('');
  const [summaryError, setSummaryError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setSummaryError('');
    api.get<{ data: DaySummary }>('/day-close/summary', { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setSummary(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setSummaryError('Could not load today’s register summary.');
    });
    return () => controller.abort();
  }, [attempt]);

  const money = (amount: number) => formatAmount(amount, currency);
  const expectedTotalCash = (summary?.expected_cash ?? 0) + Number(openingCashFloat);
  const cashDiscrepancy = Number((Number(actualCashCounted) - expectedTotalCash).toFixed(2));

  const closeRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!summary || isSubmitting) return;
    setIsSubmitting(true);
    setSaveError('');
    setSavedDate('');
    try {
      const res = await api.post<{ data: { business_date: string } }>('/day-close/close', {
        business_date: summary.business_date,
        actual_cash_counted: Number(actualCashCounted),
        opening_cash_float: Number(openingCashFloat),
        notes: notes.trim() || null,
      });
      setSavedDate(res.data.data.business_date);
    } catch (err: any) {
      setSaveError(err.response?.data?.detail?.message || err.response?.data?.error?.message || 'Could not save the register closure.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 font-sans md:p-6 lg:p-8">
      <header className="flex flex-col gap-3 border-b border-aura-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-aura-accentLight text-aura-accent">
            <Clock aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-extrabold text-aura-text md:text-3xl">Close the day</h1>
            <p className="mt-1 text-sm text-aura-muted">Count the cash in the drawer, check payments, and close the register for today.</p>
          </div>
        </div>
        {view === 'today' && summary && (
          <div className="flex w-fit shrink-0 items-center gap-2 rounded-xl border border-aura-border bg-aura-card px-3 py-2 text-sm font-semibold">
            <Calendar aria-hidden="true" className="h-4 w-4 text-aura-muted" />
            <time dateTime={summary.business_date}>{formatBusinessDate(summary.business_date)}</time>
          </div>
        )}
      </header>

      <nav aria-label="Register closing views" className="inline-flex max-w-full gap-1 rounded-xl border border-aura-border bg-aura-card p-1">
        {([
          ['today', 'Today’s register', Receipt], ['history', 'Closing history', History],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" aria-pressed={view === id} disabled={isSubmitting} onClick={() => setView(id)}
            className={`flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-bold transition-colors ${view === id
              ? 'bg-aura-accentLight text-aura-accent' : 'text-aura-muted hover:bg-aura-bg hover:text-aura-text'}`}>
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />{label}
          </button>
        ))}
      </nav>

      {view === 'history' ? <DayCloseHistory currency={currency} /> : summaryError ? (
        <div className="glass-card rounded-2xl border border-aura-border p-5 text-sm">
          <p role="alert">{summaryError}</p>
          <button type="button" className="mt-2 font-semibold text-aura-accent underline" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div>
      ) : !summary ? (
        <p role="status" className="rounded-2xl border border-aura-border p-5 text-sm text-aura-muted">Loading today’s register…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
            {paymentCards.map(({ key, title, icon: Icon, color, tab, link }) => (
              <button key={key} type="button" disabled={!onNavigate} onClick={() => onNavigate?.(tab)}
                className="glass-card group rounded-2xl border border-aura-border p-4 text-left transition-shadow enabled:hover:shadow-md">
                <span className="flex items-center gap-2 text-sm font-bold text-aura-secondary">
                  <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${color}`} />{title}
                </span>
                <span className="my-1 block break-words font-mono text-lg font-black text-aura-text md:text-xl">{money(summary[key])}</span>
                {onNavigate && <span className="flex items-center gap-1 text-xs text-aura-muted group-hover:text-aura-text">
                  {link} <ArrowUpRight aria-hidden="true" className="h-3 w-3 shrink-0" />
                </span>}
              </button>
            ))}
          </div>

          <form onSubmit={closeRegister} className="glass-card-elevated space-y-5 rounded-2xl border border-aura-border p-4 sm:p-6">
            <h2 className="flex items-center gap-2 border-b border-aura-border pb-3 text-lg font-extrabold text-aura-text">
              <Receipt aria-hidden="true" className="h-5 w-5 text-aura-accent" /> Count the cash drawer
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm font-bold text-aura-text">
                <span>Opening cash float ({currency})</span>
                <input required type="number" min="0" step="0.01" className="input-base w-full font-mono"
                  value={openingCashFloat} onChange={(event) => setOpeningCashFloat(event.target.value)} />
              </label>
              <label className="space-y-1.5 text-sm font-bold text-aura-text">
                <span>Actual cash counted ({currency})</span>
                <input required type="number" min="0" step="0.01" className="input-base w-full font-mono"
                  value={actualCashCounted} onChange={(event) => setActualCashCounted(event.target.value)} />
              </label>
            </div>
            <dl className="space-y-3 rounded-xl border border-aura-border bg-aura-bg p-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-aura-secondary">Expected cash in the drawer</dt>
                <dd className="font-mono font-bold">{money(expectedTotalCash)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-aura-secondary">Cash you counted</dt>
                <dd className="font-mono font-bold">{actualCashCounted === '' ? '—' : money(Number(actualCashCounted))}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-aura-border pt-3">
                <dt className="font-bold">Cash difference</dt>
                <dd><CashDifference value={actualCashCounted === '' ? undefined : cashDiscrepancy} currency={currency} /></dd>
              </div>
            </dl>
            <label className="block space-y-1.5 text-sm font-bold text-aura-text">
              <span>Closing notes</span>
              <textarea rows={2} placeholder="Optional notes about the cash count or handover" value={notes}
                onChange={(event) => setNotes(event.target.value)} className="input-base w-full resize-y font-normal" />
            </label>
            {saveError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{saveError}</p>}
            {savedDate && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-aura-accentLight p-3 text-sm">
                <p role="status">Closure for {formatBusinessDate(savedDate)} saved.</p>
                <button type="button" onClick={() => setView('history')} className="font-semibold text-aura-accent underline">View closing history</button>
              </div>
            )}
            <button disabled={isSubmitting}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 text-sm font-extrabold text-white shadow-md hover:bg-black disabled:opacity-50 dark:bg-white dark:text-zinc-950">
              <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-emerald-400 dark:text-emerald-600" />
              {isSubmitting ? 'Saving closure…' : 'Close the register'}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
