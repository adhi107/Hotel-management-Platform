import React, { useState } from 'react';
import { ArrowRight, Check, Store } from 'lucide-react';
import api from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { useToast } from '../../context/ToastContext';
import type { BusinessType } from '../../types';

const businessTypes: Array<{ type: BusinessType; description: string }> = [
  { type: 'Restaurant', description: 'Take table orders and send them to the kitchen.' },
  { type: 'Cafe', description: 'Handle counter sales and table orders.' },
  { type: 'Juice Center', description: 'Take quick counter payments for drinks.' },
  { type: 'Tea Shop', description: 'Sell tea and snacks at the counter.' },
  { type: 'Food Stall', description: 'Ring up orders and take payments quickly.' },
  { type: 'Bakery', description: 'Sell baked items and track stock.' },
  { type: 'Cloud Kitchen', description: 'Prepare delivery and takeaway orders.' },
  { type: 'Food Truck', description: 'Take orders and payments at a mobile counter.' },
  { type: 'Catering', description: 'Set up a workspace for catering orders.' },
  { type: 'Custom', description: 'Start with the standard tools and adjust them in Settings.' },
];

export const SetupWizard: React.FC<{ onComplete: () => void }> = ({ onComplete }) => {
  const { applyBusinessTemplate, tenant } = useAuthStore();
  const toast = useToast();
  const isDemoWorkspace = import.meta.env.DEV && tenant?.id === 'tenant-aura-enterprise-001';
  const current = tenant?.business_type;
  const [selected, setSelected] = useState<BusinessType>(current && businessTypes.some(item => item.type === current) ? current : 'Restaurant');
  const [loadSampleData, setLoadSampleData] = useState(false);
  const [saving, setSaving] = useState(false);

  const apply = async () => {
    if (saving) return;
    setSaving(true);
    try {
      if (loadSampleData && isDemoWorkspace) await api.post('/seed/generate');
      if (!await applyBusinessTemplate(selected)) {
        toast.error('Setup could not be saved', 'Try again in a moment.');
        return;
      }
      toast.success('Business setup saved', `${selected} tools are ready.`);
      onComplete();
    } catch {
      toast.error('Setup could not be saved', 'The sample data could not be loaded. Try again with it turned off.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="max-w-3xl mx-auto p-4 sm:p-6 space-y-4">
      <header>
        <h1 className="workspace-title">Business setup</h1>
        <p className="text-sm text-aura-muted mt-1">Choose your business type to start with its recommended tools.</p>
      </header>
      <fieldset disabled={saving} className="glass-card rounded-2xl p-4 sm:p-5 space-y-4">
        <legend className="sr-only">Business type</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {businessTypes.map(({ type, description }) => (
            <label key={type}
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-aura-accent ${selected === type ? 'bg-aura-primaryLight border-aura-action' : 'border-aura-border hover:bg-aura-dark'}`}>
              <input type="radio" name="setup-business-type" className="sr-only" value={type}
                checked={selected === type} onChange={() => setSelected(type)} />
              <Store size={17} className="text-aura-accent mt-0.5 shrink-0" aria-hidden="true" />
              <span className="flex-1">
                <strong className="block text-sm">{type}</strong>
                <span className="block text-xs text-aura-muted">{description}</span>
              </span>
              {selected === type && <Check size={16} className="shrink-0 text-aura-blue" aria-hidden="true" />}
            </label>
          ))}
        </div>
        {isDemoWorkspace && (
          <label className="flex items-start gap-2 border-t border-aura-border pt-3 text-xs text-aura-secondary">
            <input type="checkbox" className="mt-0.5" checked={loadSampleData}
              onChange={event => setLoadSampleData(event.target.checked)} />
            <span><strong className="block">Load sample data</strong> Add sample dishes and orders for practice.</span>
          </label>
        )}
        <button type="button" disabled={saving} className="btn-primary min-h-11" onClick={apply}>
          {saving ? 'Saving…' : 'Apply business setup'} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </fieldset>
    </section>
  );
};
