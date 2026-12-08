import React, { useState } from 'react';
import { Sliders, Sparkles, Building2, Palette, ShieldCheck, CheckCircle2, Check, Store } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { BillTemplate, BusinessType, UiMode } from '../../types';
import { useToast } from '../../context/ToastContext';
import { workspaceModeLabels } from '../../components/workspaceModules';
import { BillChargeFields, toBillCharges, toChargeDrafts } from '../orders/BillChargeFields';
import { billPaperSizes } from '../../utils/billing';
import { getCurrencySymbol } from '../../utils/currency';

export const BusinessSettingsView: React.FC = () => {
  const { tenant, user, uiMode, setUiMode, applyBusinessTemplate, updateBusinessProfile, saveBillTemplate } = useAuthStore();
  const toast = useToast();
  
  const [selectedTemplate, setSelectedTemplate] = useState<string>(tenant?.business_type || 'Restaurant');
  const [restaurantName, setRestaurantName] = useState(tenant?.config?.restaurant_name || tenant?.name || '');
  const [taxPercent, setTaxPercent] = useState<string>(String(tenant?.config?.tax_percent ?? 5));
  const [saving, setSaving] = useState(false);
  const [savingBill, setSavingBill] = useState(false);
  const [billPaper, setBillPaper] = useState<BillTemplate['paper_size']>(tenant?.bill_template?.paper_size ?? 'a4');
  const [charges, setCharges] = useState(() => toChargeDrafts(tenant?.bill_template?.charges ?? []));

  const handleSaveBill = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingBill(true);
    try {
      await saveBillTemplate({ paper_size: billPaper, charges: toBillCharges(charges) });
      toast.success('Bill template saved');
    } catch {
      toast.error('Couldn’t save the bill template', 'Check the charges and try again.');
    } finally {
      setSavingBill(false);
    }
  };

  const businessTypes: BusinessType[] = [
    'Restaurant',
    'Cafe',
    'Juice Center',
    'Tea Shop',
    'Coffee Shop',
    'Bakery',
    'Food Stall',
    'Food Truck',
    'Cloud Kitchen',
    'Catering',
    'Tiffin Center',
    'Custom'
  ];

  const handleTemplateApply = async (name: BusinessType) => {
    setSaving(true);
    try {
      if (await applyBusinessTemplate(name)) {
        setSelectedTemplate(name);
        toast.success('Business type updated', 'The recommended tools are ready.');
      } else {
        toast.error('Business type could not be updated', 'Try again in a moment.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!restaurantName.trim()) {
      toast.error('Enter a name for receipts');
      return;
    }
    setSaving(true);
    try {
      const saved = await updateBusinessProfile(
        selectedTemplate as BusinessType,
        tenant?.business_size || 'small',
        uiMode,
        undefined,
        { restaurant_name: restaurantName.trim(), tax_percent: Number(taxPercent) },
      );
      if (saved) toast.success('Settings saved');
      else toast.error('Settings could not be saved', 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-6 max-w-5xl mx-auto font-sans">
      {/* Header */}
      <div className="pb-2 border-b border-aura-border">
        <div className="flex items-center gap-2 mb-1">
          <span className="w-7 h-7 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center font-bold text-xs shadow-sm">
            <Sliders className="w-4 h-4" />
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-aura-text tracking-tight">
            Settings
          </h1>
        </div>
        <p className="text-xs text-aura-muted">
          Update your business details, tax rate, and workspace tools.
        </p>
      </div>

      {/* 1. Universal Business Templates */}
      <div className="bg-aura-card rounded-3xl p-6 border border-aura-border shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Store className="w-4 h-4 text-zinc-900 dark:text-white" />
          <h3 className="text-sm font-bold text-aura-text">Business type</h3>
        </div>
        <p className="text-xs text-aura-muted">
          Choose a business type to load its recommended tools.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {businessTypes.map(t => (
            <button
              key={t}
              disabled={saving} onClick={() => void handleTemplateApply(t)}
              className={`p-3 rounded-2xl border text-left text-xs font-bold transition-all cursor-pointer ${
                selectedTemplate === t
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-zinc-900 dark:border-white shadow-md'
                  : 'bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 hover:border-zinc-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <span>{t}</span>
                {selectedTemplate === t && <Check className="w-3.5 h-3.5" />}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 2. UI Complexity Level */}
      <div className="bg-aura-card rounded-3xl p-6 border border-aura-border shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-zinc-900 dark:text-white" />
          <h3 className="text-sm font-bold text-aura-text">Which tools to show</h3>
        </div>
        <p className="text-xs text-aura-muted">
          Choose the set of tools your staff will see.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            disabled={saving} onClick={() => setUiMode('simple')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              uiMode === 'simple'
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-zinc-900 dark:border-white shadow-md'
                : 'bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-zinc-400'
            }`}
          >
            <div className="font-bold text-xs mb-1">{workspaceModeLabels.simple}</div>
            <p className={`text-[11px] leading-relaxed ${uiMode === 'simple' ? 'text-zinc-300 dark:text-zinc-700' : 'text-zinc-500 dark:text-zinc-400'}`}>
              Quick sales, order history, and customer credit.
            </p>
          </button>

          <button
            disabled={saving} onClick={() => setUiMode('standard')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              uiMode === 'standard'
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-zinc-900 dark:border-white shadow-md'
                : 'bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-zinc-400'
            }`}
          >
            <div className="font-bold text-xs mb-1">{workspaceModeLabels.standard}</div>
            <p className={`text-[11px] leading-relaxed ${uiMode === 'standard' ? 'text-zinc-300 dark:text-zinc-700' : 'text-zinc-500 dark:text-zinc-400'}`}>
              Add table orders, kitchen orders, and sales reports.
            </p>
          </button>

          <button
            disabled={saving} onClick={() => setUiMode('advanced')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              uiMode === 'advanced'
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-zinc-900 dark:border-white shadow-md'
                : 'bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-zinc-400'
            }`}
          >
            <div className="font-bold text-xs mb-1">{workspaceModeLabels.advanced}</div>
            <p className={`text-[11px] leading-relaxed ${uiMode === 'advanced' ? 'text-zinc-300 dark:text-zinc-700' : 'text-zinc-500 dark:text-zinc-400'}`}>
              See the floor plan and more tools for tracking costs and sales.
            </p>
          </button>
        </div>
      </div>

      {/* 3. Taxes & Store Details */}
      <form onSubmit={handleSaveProfile} className="bg-aura-card rounded-3xl p-6 border border-aura-border shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-aura-text">Receipts & tax</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label htmlFor="settings-receipt-name" className="font-semibold text-aura-secondary mb-1.5 block">Name on receipts</label>
            <input
              id="settings-receipt-name"
              type="text" required
              value={restaurantName}
              onChange={(e) => setRestaurantName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white font-medium focus:outline-none focus:border-zinc-900 dark:focus:border-white"
            />
          </div>

          <div>
            <label htmlFor="settings-tax" className="font-semibold text-aura-secondary mb-1.5 block">Tax rate (%)</label>
            <input
              id="settings-tax"
              type="number" min="0" max="100" step="0.01" required
              value={taxPercent}
              onChange={(e) => setTaxPercent(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white font-bold font-mono focus:outline-none focus:border-zinc-900 dark:focus:border-white"
            />
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit" disabled={saving}
            className="px-6 py-3 rounded-xl bg-zinc-900 hover:bg-black dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-950 font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
          >
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </form>

      {user?.role === 'organization_owner' && (
        <form onSubmit={handleSaveBill} className="space-y-4 rounded-3xl border border-aura-border bg-aura-card p-4 sm:p-6">
          <h2 className="text-base font-bold">Bill template</h2>
          <div>
            <label htmlFor="default-bill-paper" className="mb-1.5 block text-sm font-semibold">Default printer paper</label>
            <select id="default-bill-paper" className="input-base min-h-11 max-w-sm" value={billPaper}
              onChange={event => setBillPaper(event.target.value as BillTemplate['paper_size'])}>
              {Object.entries(billPaperSizes).map(([size, label]) => <option value={size} key={size}>{label}</option>)}
            </select>
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-semibold">Extra charges on new orders</legend>
            <BillChargeFields charges={charges} onChange={setCharges} currency={getCurrencySymbol(tenant?.config?.currency_symbol)} />
          </fieldset>
          <button type="submit" className="btn-primary min-h-11" disabled={savingBill}>
            {savingBill ? 'Saving…' : 'Save bill template'}
          </button>
        </form>
      )}
    </div>
  );
};
