import React, { useEffect, useId, useRef, useState } from 'react';
import { Bell, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import api from '../../services/api';
import { SmartAlert } from '../../types';

interface AlertCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AlertCenterModal: React.FC<AlertCenterModalProps> = ({ isOpen, onClose }) => {
  const [alerts, setAlerts] = useState<SmartAlert[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [resolving, setResolving] = useState<string | null>(null);
  const [resolveError, setResolveError] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const fetchAlerts = async () => {
    setStatus('loading');
    setResolveError(false);
    try {
      const res = await api.get('/alerts');
      setAlerts(res.data.data || []);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    if (isOpen) {
      dialog.current?.showModal();
      void fetchAlerts();
    } else {
      dialog.current?.close();
    }
  }, [isOpen]);

  const handleResolve = async (id: string) => {
    setResolving(id);
    setResolveError(false);
    try {
      await api.patch(`/alerts/${id}/resolve`);
      setAlerts(prev => prev.filter(a => a.id !== id));
    } catch {
      setResolveError(true);
    } finally {
      setResolving(null);
    }
  };

  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-2xl border border-aura-border bg-aura-card text-aura-text shadow-2xl backdrop:bg-black/50"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="flex max-h-[min(32rem,82dvh)] flex-col">
        <header className="flex items-center justify-between border-b border-aura-border px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-aura-accentLight text-aura-accent">
              <Bell size={17} aria-hidden="true" />
            </span>
            <h2 id={titleId} className="text-base font-bold">Notifications</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close notifications"
            className="grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-aura-dark">
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
          {resolveError && <p role="alert" className="text-sm text-aura-rose">Couldn’t resolve the notification. Try again.</p>}
          {status === 'loading' ? (
            <p role="status" className="p-4 text-center text-sm text-aura-muted">Loading…</p>
          ) : status === 'error' ? (
            <div className="space-y-3 p-4 text-center text-sm">
              <p role="alert">Couldn’t load notifications.</p>
              <button type="button" className="btn-secondary min-h-11" onClick={() => void fetchAlerts()}>Retry</button>
            </div>
          ) : alerts.length > 0 ? (
            alerts.map(a => (
              <div
                key={a.id}
                className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3.5 text-sm ${
                  a.severity === 'critical'
                    ? 'bg-aura-rose/10 border-aura-rose/30 text-aura-rose'
                    : a.severity === 'warning'
                    ? 'bg-aura-amber/10 border-aura-amber/30 text-aura-amber'
                    : 'bg-aura-blue/10 border-aura-blue/30 text-aura-blue'
                }`}
              >
                <div className="min-w-0 flex-1 basis-40 space-y-1">
                  <h3 className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />
                    <span>{a.title}</span>
                  </h3>
                  <p className="text-sm text-aura-muted">{a.message}</p>
                </div>
                <button type="button" onClick={() => void handleResolve(a.id)} disabled={resolving !== null}
                  className="btn-secondary min-h-11">
                  {resolving === a.id ? 'Resolving…' : 'Resolve'}
                </button>
              </div>
            ))
          ) : (
            <div className="p-6 text-center text-sm text-aura-muted">
              <CheckCircle2 size={28} className="mx-auto mb-2 text-aura-emerald" aria-hidden="true" />
              <p>No notifications</p>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
};
