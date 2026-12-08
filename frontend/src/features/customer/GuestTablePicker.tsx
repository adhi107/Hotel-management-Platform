import React, { useId, useRef, useState } from 'react';
import { Check, ChevronRight, UtensilsCrossed, X } from 'lucide-react';

export interface GuestTable {
  id: string;
  number: string;
  capacity?: number;
  shape?: string;
  area?: string;
}

const TableIllustration: React.FC<{ shape?: string; capacity?: number }> = ({ shape, capacity }) => {
  const seats = capacity || 4;
  const round = shape === 'round';
  const chairs = seats <= 4
    ? [[24, 2, 16, 6], [24, 40, 16, 6], [1, 16, 7, 16], [56, 16, 7, 16]]
    : [[17, 2, 12, 6], [35, 2, 12, 6], [17, 40, 12, 6], [35, 40, 12, 6],
      [1, 11, 7, 10], [56, 11, 7, 10], [1, 27, 7, 10], [56, 27, 7, 10]];
  return (
    <svg viewBox="0 0 64 48" width="64" height="48" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2">
        {chairs.slice(0, seats).map(([x, y, width, height]) => (
          <rect key={x + ':' + y} x={x} y={y} width={width} height={height} rx="2" />
        ))}
        {round
          ? <circle cx="32" cy="24" r="13" fill="currentColor" fillOpacity="0.14" />
          : <rect x={shape === 'square' ? 18 : 13} y="12" width={shape === 'square' ? 28 : 38} height="24" rx="4" fill="currentColor" fillOpacity="0.14" />}
      </g>
    </svg>
  );
};

export const GuestTablePicker: React.FC<{
  tables: GuestTable[];
  selectedId: string;
  onSelect: (id: string) => void;
  onRefresh: () => Promise<void>;
  loading: boolean;
  loadError: boolean;
  guests: number;
}> = ({ tables, selectedId, onSelect, onRefresh, loading, loadError, guests }) => {
  const [refreshing, setRefreshing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const selected = tables.find(table => table.id === selectedId);
  const areas = new Map<string, GuestTable[]>();
  for (const table of tables) {
    const area = table.area || 'Dining room';
    const group = areas.get(area) ?? [];
    group.push(table);
    areas.set(area, group);
  }

  return (
    <div>
      <button
        type="button"
        className="guest-table-trigger"
        aria-haspopup="dialog"
        disabled={loading || (!tables.length && !loadError)}
        onClick={() => {
          setRefreshing(true);
          dialog.current?.showModal();
          void onRefresh().finally(() => setRefreshing(false));
        }}
      >
        <UtensilsCrossed size={18} aria-hidden="true" />
        <span>{selected ? `Table ${selected.number}${selected.area ? ` · ${selected.area}` : ''}` : loading ? 'Checking tables…' : loadError ? 'Retry table check' : 'Choose your table'}</span>
        <ChevronRight size={17} className="ml-auto shrink-0" aria-hidden="true" />
      </button>
      {!loading && !loadError && !tables.length && <p className="text-xs text-aura-muted mt-2">No free tables for {guests} {guests === 1 ? 'guest' : 'guests'}.</p>}

      <dialog ref={dialog} className="guest-table-picker" aria-labelledby={titleId}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <header>
          <div>
            <h2 id={titleId} className="workspace-title">Choose your table</h2>
            <p className="text-xs text-aura-muted mt-1">Free tables for {guests} {guests === 1 ? 'guest' : 'guests'}.</p>
          </div>
          <button type="button" className="btn-secondary min-h-11 min-w-11 justify-center" aria-label="Close table picker"
            onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
        </header>
        <div className="guest-table-picker__areas">
          {refreshing && <p role="status">Checking tables…</p>}
          {!refreshing && loadError && <p role="alert">Couldn’t check tables. Close this window and try again.</p>}
          {!refreshing && !loadError && !tables.length && <p>No matching tables are free.</p>}
          {!refreshing && !loadError && [...areas].map(([area, group]) => (
            <section key={area}>
              <h3>{area}</h3>
              <ul>
                {group.map(table => (
                  <li key={table.id}>
                    <button type="button" aria-pressed={selectedId === table.id}
                      onClick={() => { onSelect(table.id); dialog.current?.close(); }}>
                      {selectedId === table.id && <Check size={16} className="guest-table-picker__selected" aria-hidden="true" />}
                      <TableIllustration shape={table.shape} capacity={table.capacity} />
                      <strong>Table {table.number}</strong>
                      {table.capacity && <span>{table.capacity} seats</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </dialog>
    </div>
  );
};
