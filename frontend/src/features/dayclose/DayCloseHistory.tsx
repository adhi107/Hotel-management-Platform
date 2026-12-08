import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, History, SlidersHorizontal } from 'lucide-react';
import { Pagination } from '../../components/Pagination';
import api from '../../services/api';
import { formatAmount } from '../../utils/currency';
import { formatOrderDateTime } from '../../utils/orderDateTime';

const paymentFields = [
  ['cash_sales', 'Cash sales'],
  ['upi_sales', 'UPI sales'],
  ['card_sales', 'Card sales'],
  ['khata_credit_sales', 'Khata credit'],
] as const;
const drawerFields = [
  ['opening_cash_float', 'Opening float'],
  ['expected_cash_in_drawer', 'Expected cash'],
  ['actual_cash_counted', 'Cash counted'],
] as const;
const amountFields = [
  ['total_sales', 'Total sales'], ...paymentFields, ['total_expenses', 'Expenses'],
  ...drawerFields, ['cash_discrepancy', 'Cash difference'],
] as const;
type AmountField = typeof amountFields[number][0];
type CloseRecord = Partial<Record<AmountField, number>> & {
  id: string;
  business_date: string;
  total_orders?: number;
  closed_at?: string;
  closed_by_name?: string;
  notes?: string;
};
type HistoryResult = { items: CloseRecord[]; total: number };

const defaultFilters = {
  from_date: '', to_date: '', amount_field: 'total_sales' as AmountField,
  min_amount: '', max_amount: '', sort: 'newest',
};
const PAGE_SIZE = 10;
const inputClass = 'input-base w-full min-w-0 min-h-10 text-sm';
const rowClass = 'md:grid md:grid-cols-[1.25fr_1fr_1fr_1.25fr_1rem] md:items-center md:gap-4';
const businessDateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

export function formatBusinessDate(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? date : businessDateFormatter.format(parsed);
}

export function CashDifference({ value, currency }: { value?: number; currency: string }) {
  if (value == null) return <span className="text-aura-muted">—</span>;
  const color = value < 0 ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
    : value > 0 ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
      : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  return (
    <span className={`inline-flex max-w-full flex-wrap items-center gap-x-1.5 rounded-lg px-2 py-1 text-xs font-semibold ${color}`}>
      {value < 0 ? 'Shortage' : value > 0 ? 'Overage' : 'Balanced'}
      {value !== 0 && (
        <span className="font-mono whitespace-nowrap">
          {value < 0 ? '−' : '+'}{formatAmount(Math.abs(value), currency)}
        </span>
      )}
    </span>
  );
}

export function DayCloseHistory({ currency }: { currency: string }) {
  const [draft, setDraft] = useState(defaultFilters);
  const [filters, setFilters] = useState(defaultFilters);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<HistoryResult | null>(null);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setResult(null);
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''));

    api.get<{ data: HistoryResult }>('/day-close/history', {
      params: { ...params, page, page_size: PAGE_SIZE }, signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      const lastPage = Math.max(1, Math.ceil(data.data.total / PAGE_SIZE));
      if (page > lastPage) setPage(lastPage);
      else setResult(data.data);
    }).catch((err) => {
      if (!controller.signal.aborted) {
        setError(err.response?.data?.detail?.message || err.response?.data?.error?.message || 'Could not load closing history.');
      }
    });
    return () => controller.abort();
  }, [filters, page, attempt]);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft.from_date && draft.to_date && draft.from_date > draft.to_date) {
      setFilterError('The start date must be on or before the end date.');
      return;
    }
    if (draft.min_amount && draft.max_amount && Number(draft.min_amount) > Number(draft.max_amount)) {
      setFilterError('The minimum amount must be at or below the maximum.');
      return;
    }
    setFilterError('');
    setPage(1);
    setFilters({ ...draft });
  };

  const resetFilters = () => {
    setFilterError('');
    setDraft(defaultFilters);
    setFilters(defaultFilters);
    setPage(1);
  };

  const hasFilters = Boolean(filters.from_date || filters.to_date || filters.min_amount || filters.max_amount);
  const comparisonField = filters.amount_field === 'total_sales' || filters.amount_field === 'cash_discrepancy'
    ? 'actual_cash_counted' : filters.amount_field;
  const comparisonLabel = amountFields.find(([field]) => field === comparisonField)?.[1];
  const money = (value?: number) => value == null ? '—' : formatAmount(value, currency);

  return (
    <section aria-labelledby="closing-history-heading" className="space-y-4">
      <div className="glass-card rounded-2xl border border-aura-border p-4 sm:p-5">
        <h2 id="closing-history-heading" className="flex items-center gap-2 text-lg font-bold text-aura-text">
          <History aria-hidden="true" className="h-5 w-5 text-aura-accent" />
          Closing history
        </h2>
        <p className="mt-1 text-sm text-aura-muted">Review saved closures and open any record for its payment and drawer breakdown.</p>
        <form onSubmit={applyFilters} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {([
              ['from_date', 'From date', 'date'], ['to_date', 'To date', 'date'],
            ] as const).map(([field, label, type]) => (
              <label key={field} className="min-w-0 space-y-1 text-xs font-semibold text-aura-secondary">
                <span>{label}</span>
                <input type={type} className={inputClass} value={draft[field]}
                  onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} />
              </label>
            ))}
            <label className="col-span-2 min-w-0 space-y-1 text-xs font-semibold text-aura-secondary sm:col-span-1">
              <span>Amount to compare</span>
              <select value={draft.amount_field} className={inputClass}
                onChange={(event) => setDraft({ ...draft, amount_field: event.target.value as AmountField })}>
                {amountFields.map(([field, label]) => <option key={field} value={field}>{label}</option>)}
              </select>
            </label>
            {([
              ['min_amount', 'Minimum amount'], ['max_amount', 'Maximum amount'],
            ] as const).map(([field, label]) => (
              <label key={field} className="min-w-0 space-y-1 text-xs font-semibold text-aura-secondary">
                <span>{label} ({currency})</span>
                <input type="number" step="0.01" placeholder="Any" className={inputClass} value={draft[field]}
                  onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} />
              </label>
            ))}
            <label className="col-span-2 min-w-0 space-y-1 text-xs font-semibold text-aura-secondary sm:col-span-1">
              <span>Sort by</span>
              <select value={draft.sort} className={inputClass}
                onChange={(event) => setDraft({ ...draft, sort: event.target.value })}>
                <option value="newest">Newest date first</option>
                <option value="oldest">Oldest date first</option>
                <option value="amount_high">Highest selected amount</option>
                <option value="amount_low">Lowest selected amount</option>
              </select>
            </label>
          </div>
          {filterError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{filterError}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-aura-accentLight px-4 text-sm font-bold text-aura-accent hover:bg-aura-dark">
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4" /> Apply filters
            </button>
            <button type="button" className="min-h-10 px-2 text-sm font-semibold text-aura-muted hover:text-aura-text"
              onClick={resetFilters}>Reset filters</button>
          </div>
        </form>
      </div>

      <div className="glass-card overflow-hidden rounded-2xl border border-aura-border" aria-busy={!result && !error}>
        {error ? (
          <div className="p-6 text-center text-sm">
            <p role="alert" className="text-aura-text">{error}</p>
            <button type="button" className="mt-3 font-semibold text-aura-accent underline"
              onClick={() => setAttempt((value) => value + 1)}>Try again</button>
          </div>
        ) : !result ? (
          <p role="status" className="p-6 text-center text-sm text-aura-muted">Loading closing history…</p>
        ) : result.total === 0 ? (
          <div className="p-7 text-center">
            <p className="text-sm font-bold text-aura-text">
              {hasFilters ? 'No closures match these filters' : 'No saved closures yet'}
            </p>
            <p className="mt-1 text-sm text-aura-muted">
              {hasFilters ? 'Try a wider date or amount range.' : 'Saved register closures will appear here.'}
            </p>
          </div>
        ) : (
          <>
            <div aria-hidden="true" className={`${rowClass} hidden border-b border-aura-border bg-aura-bg px-5 py-3 text-xs font-semibold text-aura-muted`}>
              <span>Business date</span><span>Total sales</span><span>{comparisonLabel}</span><span>Cash difference</span>
            </div>
            <div className="divide-y divide-aura-border">
              {result.items.map((record) => (
                <details key={record.id} className="group">
                  <summary className={`${rowClass} relative grid cursor-pointer list-none grid-cols-2 gap-x-3 gap-y-2 px-4 py-4 text-sm hover:bg-aura-bg focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-aura-accent sm:px-5 [&::-webkit-details-marker]:hidden`}>
                    <span className="col-span-2 pr-6 md:col-span-1 md:pr-0">
                      <time dateTime={record.business_date} className="block font-bold text-aura-text">{formatBusinessDate(record.business_date)}</time>
                      {record.total_orders != null && (
                        <span className="mt-0.5 block text-xs text-aura-muted">{record.total_orders} {record.total_orders === 1 ? 'order' : 'orders'}</span>
                      )}
                    </span>
                    <span>
                      <span className="block text-xs text-aura-muted md:sr-only">Total sales</span>
                      <span className="font-mono font-bold tabular-nums">{money(record.total_sales)}</span>
                    </span>
                    <span>
                      <span className="block text-xs text-aura-muted md:sr-only">{comparisonLabel}</span>
                      <span className="font-mono tabular-nums">{money(record[comparisonField])}</span>
                    </span>
                    <span className="col-span-2 md:col-span-1">
                      <span className="sr-only">Cash difference</span>
                      <CashDifference value={record.cash_discrepancy} currency={currency} />
                    </span>
                    <ChevronDown aria-hidden="true" className="absolute right-4 top-4 h-4 w-4 text-aura-muted group-open:rotate-180 md:static" />
                  </summary>
                  <div className="grid gap-5 border-t border-aura-border bg-aura-bg px-4 py-5 sm:grid-cols-2 sm:px-5">
                    <div>
                      <h3 className="mb-2 text-sm font-bold">Payment breakdown</h3>
                      <dl className="space-y-2">
                        {[...paymentFields, ['total_expenses', 'Expenses'] as const].map(([field, label]) => (
                          <div key={field} className="flex items-baseline justify-between gap-3 text-sm">
                            <dt className="text-aura-muted">{label}</dt>
                            <dd className="font-mono tabular-nums">{money(record[field])}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                    <div>
                      <h3 className="mb-2 text-sm font-bold">Cash drawer</h3>
                      <dl className="space-y-2">
                        {drawerFields.map(([field, label]) => (
                          <div key={field} className="flex items-baseline justify-between gap-3 text-sm">
                            <dt className="text-aura-muted">{label}</dt>
                            <dd className="font-mono tabular-nums">{money(record[field])}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                    <div className="space-y-1 border-t border-aura-border pt-3 text-sm sm:col-span-2">
                      <p className="text-aura-muted">
                        Closed {record.closed_by_name && <>by <span className="font-semibold text-aura-text">{record.closed_by_name.replace(/_/g, ' ')}</span> </>}
                        {record.closed_at && <time dateTime={record.closed_at}>{formatOrderDateTime(record.closed_at)}</time>}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-aura-text">{record.notes?.trim() || 'No closing notes recorded.'}</p>
                    </div>
                  </div>
                </details>
              ))}
            </div>
            <Pagination currentPage={page} totalItems={result.total} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="closures" />
          </>
        )}
      </div>
    </section>
  );
}
