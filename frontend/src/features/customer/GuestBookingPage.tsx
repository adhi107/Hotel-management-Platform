import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Minus, Package, Plus, Search, ShoppingBag, UtensilsCrossed, X } from 'lucide-react';
import { Pagination } from '../../components/Pagination';
import api from '../../services/api';
import { formatAmount, getCurrencySymbol } from '../../utils/currency';
import { billTax, billTotal } from '../../utils/billing';
import type { BillCharge } from '../../types';
import { GuestTablePicker, type GuestTable } from './GuestTablePicker';

type Mode = 'dine_in' | 'takeaway';
type Location = { id: string; restaurant: string; name: string; city?: string; modes: Mode[] };
type MenuProduct = { id: string; name: string; price: number; description?: string; image_url?: string; category_id?: string };
type Menu = {
  currency: string;
  tax_percent?: number;
  charges?: BillCharge[];
  categories: { id: string; name: string }[];
  products: MenuProduct[];
  tables: GuestTable[];
};
type Confirmation = { number: string; total: number; status: string; table_number?: string; guests?: number };
type Availability = { branchId: string; guests: number; tables: GuestTable[] };
type MenuSort = 'name' | 'price_asc' | 'price_desc';
const MENU_PAGE_SIZE = 6;

const QuantityButtons: React.FC<{
  product: MenuProduct;
  quantity: number;
  onChange: (quantity: number) => void;
}> = ({ product, quantity, onChange }) => (
  <div className="guest-booking__quantity">
    {quantity > 0 && (
      <>
        <button type="button" aria-label={`Remove one ${product.name}`} onClick={() => onChange(quantity - 1)}><Minus size={16} /></button>
        <span>{quantity}</span>
      </>
    )}
    <button type="button" disabled={quantity >= 20} aria-label={`Add ${product.name}`} onClick={() => onChange(quantity + 1)}><Plus size={16} /></button>
  </div>
);

const modeOptions = [
  { id: 'dine_in', label: 'Dine in', Icon: UtensilsCrossed },
  { id: 'takeaway', label: 'Parcel', Icon: Package },
] as const;

interface Props {
  onBack: () => void;
}

export const GuestBookingPage: React.FC<Props> = ({ onBack }) => {
  const [mode, setMode] = useState<Mode>('dine_in');
  const [locations, setLocations] = useState<Location[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [locationId, setLocationId] = useState('');
  const [menu, setMenu] = useState<Menu | null>(null);
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<MenuSort>('name');
  const [page, setPage] = useState(1);
  const [table, setTable] = useState('');
  const [guestCount, setGuestCount] = useState('2');
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [tableError, setTableError] = useState(false);
  const refreshTables = useRef<() => Promise<void>>(async () => {});
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [sending, setSending] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const requestRef = useRef<{ body: string; id: string }>();
  const isSending = useRef(false);
  const checkout = useRef<HTMLElement>(null);
  const menuSection = useRef<HTMLElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    setLoadingLocations(true);
    api.get('/guest-ordering/locations', { signal: abort.signal })
      .then(response => setLocations(response.data.data))
      .catch(() => { if (!abort.signal.aborted) setError('Restaurants could not be loaded.'); })
      .finally(() => { if (!abort.signal.aborted) setLoadingLocations(false); });
    return () => abort.abort();
  }, [retry]);

  const available = locations.filter(location => location.modes.includes(mode));
  const selectedLocation = available.find(location => location.id === locationId) ?? available[0];
  const branchId = selectedLocation?.id;
  const guests = Number(guestCount);
  const validGuests = Number.isInteger(guests) && guests >= 1 && guests <= 10_000;
  const currentAvailability = availability?.branchId === branchId && availability?.guests === guests ? availability : null;
  const selectedTable = currentAvailability?.tables.find(item => item.id === table);

  useEffect(() => {
    setMenu(null);
    setLoadingMenu(Boolean(branchId));
    if (!branchId) return;
    const abort = new AbortController();
    let pending: Promise<void> | null = null;
    let loaded = false;
    const refresh = () => {
      pending ??= api.get(`/guest-ordering/locations/${encodeURIComponent(branchId)}/menu`, { params: { mode }, signal: abort.signal })
        .then(response => {
          if (!abort.signal.aborted) {
            setMenu(response.data.data);
            loaded = true;
          }
        })
        .catch(() => { if (!abort.signal.aborted && !loaded) setError('The menu could not be loaded.'); })
        .finally(() => {
          pending = null;
          if (!abort.signal.aborted) setLoadingMenu(false);
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 8000);
    window.addEventListener('focus', refresh);
    return () => {
      abort.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [branchId, mode, retry]);

  useEffect(() => {
    if (!menu || sending || confirmation) return;
    const available = new Set(menu.products.map(product => product.id));
    if (Object.entries(cart).some(([id, quantity]) => quantity > 0 && !available.has(id))) {
      setCart(current => Object.fromEntries(Object.entries(current).filter(([id]) => available.has(id))));
      setError('Unavailable dishes were removed. Review your order.');
    }
  }, [menu, cart, sending, confirmation]);

  useEffect(() => {
    if (!branchId || mode !== 'dine_in' || !validGuests || confirmation) return;
    const abort = new AbortController();
    let pending: Promise<void> | null = null;
    setTableError(false);
    const load = () => {
      pending ??= api.get(`/guest-ordering/locations/${encodeURIComponent(branchId)}/tables`, {
        params: { guests },
        signal: abort.signal,
      }).then(response => {
        if (!abort.signal.aborted) {
          setAvailability({ branchId, guests, tables: response.data.data });
          setTableError(false);
        }
      }).catch(() => {
        if (!abort.signal.aborted) setTableError(true);
      }).finally(() => { pending = null; });
      return pending;
    };
    refreshTables.current = load;
    void load();
    const timer = window.setInterval(() => { if (!isSending.current) void load(); }, 6000);
    return () => {
      abort.abort();
      window.clearInterval(timer);
      refreshTables.current = async () => {};
    };
  }, [branchId, mode, guests, validGuests, confirmation]);

  useEffect(() => {
    if (table && currentAvailability && !selectedTable && !sending && !confirmation) {
      setTable('');
      setError('That table is no longer free. Choose another one.');
    }
  }, [table, currentAvailability, selectedTable, sending, confirmation]);

  const resetSelection = () => {
    setMenu(null);
    setCart({});
    setCategory('');
    setSearch('');
    setPage(1);
    setTable('');
    setAvailability(null);
    setError('');
  };

  const retryLoading = () => {
    setError('');
    setRetry(value => value + 1);
  };

  const query = search.trim().toLowerCase();
  const matching = (menu?.products.filter(product => (
    (!category || product.category_id === category) && product.name.toLowerCase().includes(query)
  )) ?? []).sort((left, right) => {
    if (sort === 'price_asc') return left.price - right.price || left.name.localeCompare(right.name);
    if (sort === 'price_desc') return right.price - left.price || left.name.localeCompare(right.name);
    return left.name.localeCompare(right.name);
  });
  const visibleProducts = matching.slice((page - 1) * MENU_PAGE_SIZE, page * MENU_PAGE_SIZE);
  const selected = menu?.products.filter(product => cart[product.id] > 0) ?? [];
  const subtotal = selected.reduce((sum, item) => sum + item.price * cart[item.id], 0);
  const taxRate = menu?.tax_percent ?? 5;
  const tax = billTax(subtotal, taxRate);
  const charges = selected.length ? menu?.charges ?? [] : [];
  const total = billTotal(subtotal, tax, charges);
  const currency = getCurrencySymbol(menu?.currency);
  const changeQuantity = (product: MenuProduct, quantity: number) => {
    if (!cart[product.id] && selected.length >= 40) {
      setError('An order can contain up to 40 different dishes.');
      return;
    }
    setError('');
    setCart(value => ({ ...value, [product.id]: quantity }));
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSending.current || !branchId || !selected.length) return;
    if (mode === 'dine_in' && (!validGuests || !selectedTable || tableError)) return;
    if (mode === 'takeaway' && !name.trim()) {
      setError('Enter a pickup name for your parcel.');
      return;
    }
    const payload = {
      mode,
      table_id: mode === 'dine_in' ? table : undefined,
      guests: mode === 'dine_in' ? guests : undefined,
      pickup_name: mode === 'takeaway' ? name.trim() : undefined,
      expected_total: total,
      items: selected.map(item => ({ product_id: item.id, quantity: cart[item.id] })),
    };
    isSending.current = true;
    setSending(true);
    setError('');
    try {
      const body = JSON.stringify([branchId, payload]);
      if (requestRef.current?.body !== body) requestRef.current = { body, id: crypto.randomUUID() };
      const response = await api.post(`/guest-ordering/locations/${encodeURIComponent(branchId)}/orders`, {
        ...payload, request_id: requestRef.current.id,
      });
      setConfirmation(response.data.data);
    } catch (err: any) {
      const problem = err.response?.data?.detail ?? err.response?.data?.error;
      if (problem?.code === 'BILL_TOTAL_CHANGED' || problem?.code === 'ITEM_UNAVAILABLE') {
        setRetry(value => value + 1);
      } else if (mode === 'dine_in' && problem?.code === 'TABLE_UNAVAILABLE') {
        setTable('');
        void refreshTables.current();
      }
      setError(err.response?.data?.error?.message || err.response?.data?.detail?.message || 'The order could not be sent. Try again.');
    } finally {
      isSending.current = false;
      setSending(false);
    }
  };

  return (
    <main className="guest-booking">
      <header className="guest-booking__header">
        <button type="button" className="btn-secondary min-h-11" onClick={onBack} disabled={sending}>
          <ArrowLeft size={17} aria-hidden="true" /> Sign in
        </button>
        <span className="text-sm font-semibold">Hotel Management</span>
      </header>

      <div className="guest-booking__content">
        {confirmation ? (
          <section className="glass-card guest-booking__confirmation" aria-labelledby="guest-confirmation">
            <CheckCircle2 size={38} className="text-aura-emerald" aria-hidden="true" />
            <h1 className="workspace-title" id="guest-confirmation">
              {mode === 'takeaway' ? 'Parcel request sent' : 'Order received'}
            </h1>
            <p>{mode === 'takeaway'
              ? (confirmation.status === 'pending_approval'
                ? `The restaurant will review the parcel for ${name.trim()} before sending it to the kitchen.`
                : `The restaurant accepted the parcel for ${name.trim()}.`)
              : `Your order was sent to the kitchen for table ${confirmation.table_number || ''}.`}</p>
            <p className="font-bold">{confirmation.number} · {formatAmount(confirmation.total, currency)}</p>
            <button type="button" className="btn-primary min-h-11" onClick={() => {
              setConfirmation(null); setCart({}); setTable(''); setAvailability(null); setName(''); requestRef.current = undefined;
            }}>Book another order</button>
          </section>
        ) : (
          <>
            <section className="workspace-banner">
              <h1 className="workspace-title">Book my order</h1>
              <p className="workspace-banner__description mt-2">Choose a restaurant for dine-in service or a parcel.</p>
            </section>

            <form onSubmit={submit} aria-busy={sending}>
              <fieldset disabled={sending} className="guest-booking__form">
                <div className="guest-booking__location">
                  <div className="guest-booking__modes" aria-label="Order type" role="group">
                    {modeOptions.map(({id, label, Icon}) => (
                      <button key={id} type="button" aria-pressed={mode === id} onClick={() => {
                        if (mode === id) return;
                        resetSelection();
                        setMode(id);
                      }}><Icon size={20} aria-hidden="true" />{label}</button>
                    ))}
                  </div>
                  <label htmlFor="guest-location">Restaurant and location</label>
                  <select id="guest-location" className="input-base" disabled={loadingLocations || !available.length} value={branchId || ''} onChange={event => {
                    if (event.target.value === branchId) return;
                    resetSelection();
                    setLocationId(event.target.value);
                  }}>
                    {!available.length && <option value="">{loadingLocations ? 'Loading restaurants…' : 'No locations available'}</option>}
                    {available.map(location => (
                      <option key={location.id} value={location.id}>
                        {location.restaurant} · {location.name}{location.city ? `, ${location.city}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {error && !menu && (
                  <div className="alert-danger flex flex-wrap items-center justify-between gap-2" role="alert">
                    {error}
                    {!menu && <button type="button" className="btn-secondary" onClick={retryLoading}>Try again</button>}
                  </div>
                )}
                {loadingMenu && <p role="status">Loading the menu…</p>}
                {menu && (
                  <>
                    <section ref={menuSection} className="guest-booking__menu" aria-labelledby="guest-menu">
                      <div className="guest-booking__menu-header">
                        <h2 id="guest-menu" className="text-lg font-bold">Menu</h2>
                        {selected.length > 0 && (
                          <button type="button" className="btn-secondary min-h-11" onClick={() => {
                            checkout.current?.scrollIntoView({ block: 'start' });
                            checkout.current?.focus({ preventScroll: true });
                          }}><ShoppingBag size={16} aria-hidden="true" /> View order ({selected.reduce((total, item) => total + cart[item.id], 0)})</button>
                        )}
                      </div>
                      <div className="guest-booking__search">
                        <Search size={18} aria-hidden="true" />
                        <input className="input-base" type="search" placeholder="Search dishes" aria-label="Search dishes"
                          value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
                        {search && <button type="button" aria-label="Clear dish search" onClick={() => { setSearch(''); setPage(1); }}><X size={16} /></button>}
                      </div>
                      <div className="guest-booking__filters">
                        <div>
                          <label htmlFor="guest-category">Category</label>
                          <select id="guest-category" className="input-base" value={category} onChange={event => { setCategory(event.target.value); setPage(1); }}>
                            <option value="">All categories</option>
                            {menu.categories.filter(group => menu.products.some(item => item.category_id === group.id)).map(group => (
                              <option key={group.id} value={group.id}>{group.name}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="guest-sort">Sort by</label>
                          <select id="guest-sort" className="input-base" value={sort} onChange={event => { setSort(event.target.value as MenuSort); setPage(1); }}>
                            <option value="name">Name (A–Z)</option>
                            <option value="price_asc">Lowest price</option>
                            <option value="price_desc">Highest price</option>
                          </select>
                        </div>
                      </div>
                      <ul className="guest-booking__products">
                        {visibleProducts.map(product => {
                          return (
                            <li key={product.id} className="glass-card guest-booking__product">
                              {product.image_url && <img src={product.image_url} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}
                              <div>
                                <h3>{product.name}</h3>
                                {product.description && <p>{product.description}</p>}
                                <strong>{formatAmount(product.price, currency)}</strong>
                              </div>
                              <QuantityButtons product={product} quantity={cart[product.id] || 0} onChange={quantity => changeQuantity(product, quantity)} />
                            </li>
                          );
                        })}
                      </ul>
                      {!matching.length && <p className="text-aura-muted">{menu.products.length ? 'No dishes match your search.' : 'This restaurant has no available dishes.'}</p>}
                      {matching.length > MENU_PAGE_SIZE && (
                        <Pagination currentPage={page} pageSize={MENU_PAGE_SIZE} totalItems={matching.length} itemLabel="dishes"
                          onPageChange={value => {
                            setPage(value);
                            menuSection.current?.scrollIntoView({ block: 'start' });
                          }} />
                      )}
                    </section>

                    <section ref={checkout} tabIndex={-1} className="glass-card guest-booking__checkout" aria-labelledby="guest-checkout">
                      <h2 id="guest-checkout" className="text-lg font-bold">Your order</h2>
                      {selected.length ? (
                        <ul>
                          {selected.map(item => (
                            <li key={item.id}>
                              <div className="min-w-0"><span>{item.name}</span><br /><strong>{formatAmount(item.price * cart[item.id], currency)}</strong></div>
                              <QuantityButtons product={item} quantity={cart[item.id]} onChange={quantity => changeQuantity(item, quantity)} />
                            </li>
                          ))}
                        </ul>
                      ) : <p className="text-aura-muted">Add dishes from the menu.</p>}
                      {mode === 'dine_in' ? (
                        <div className="space-y-2.5">
                          <div>
                            <label htmlFor="guest-count">Guests</label>
                            <input id="guest-count" type="number" inputMode="numeric" min="1" max="10000" required
                              className="input-base max-w-32" value={guestCount}
                              onChange={event => {
                                setGuestCount(event.target.value);
                                setTable('');
                                setError('');
                              }} />
                          </div>
                          {validGuests && (
                            <GuestTablePicker
                              tables={tableError ? [] : currentAvailability?.tables ?? []}
                              selectedId={table}
                              onSelect={id => { setTable(id); setError(''); }}
                              onRefresh={() => refreshTables.current()}
                              loading={!currentAvailability && !tableError}
                              loadError={tableError}
                              guests={guests}
                            />
                          )}
                        </div>
                      ) : (
                        <div>
                          <label htmlFor="guest-pickup-name">Pickup name</label>
                          <input className="input-base" id="guest-pickup-name" autoComplete="name" maxLength={80} required
                            value={name} onChange={event => setName(event.target.value)} placeholder="Name for the parcel" />
                        </div>
                      )}
                      {selected.length > 0 && (
                        <dl className="space-y-1 text-sm">
                          <div className="flex justify-between gap-2"><dt>Subtotal</dt><dd>{formatAmount(subtotal, currency)}</dd></div>
                          <div className="flex justify-between gap-2"><dt>Tax ({taxRate}%)</dt><dd>{formatAmount(tax, currency)}</dd></div>
                          {charges.map((charge, index) => (
                            <div className="flex justify-between gap-2" key={index}><dt>{charge.name}</dt><dd>{formatAmount(charge.amount, currency)}</dd></div>
                          ))}
                        </dl>
                      )}
                      <p className="guest-booking__subtotal"><span>Total</span><strong>{formatAmount(total, currency)}</strong></p>
                      <button className="btn-primary min-h-12" type="submit" disabled={!selected.length || (mode === 'dine_in' && (!selectedTable || tableError)) || sending}>
                        {sending ? 'Sending…' : mode === 'dine_in' ? 'Send to kitchen' : 'Request parcel'}
                      </button>
                      {error && menu && <p className="text-aura-rose" role="alert">{error}</p>}
                    </section>
                  </>
                )}
              </fieldset>
            </form>
          </>
        )}
      </div>
    </main>
  );
};
