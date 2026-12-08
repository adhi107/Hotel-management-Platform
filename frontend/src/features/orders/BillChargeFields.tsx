import React from 'react';
import { Plus, X } from 'lucide-react';
import type { BillCharge } from '../../types';

export type ChargeDraft = { name: string; amount: string };

export function toChargeDrafts(charges: BillCharge[]): ChargeDraft[] {
  return charges.map(charge => ({ name: charge.name, amount: String(charge.amount) }));
}

export function toBillCharges(drafts: ChargeDraft[]): BillCharge[] {
  return drafts.map(draft => ({ name: draft.name.trim(), amount: Number(draft.amount) }));
}

interface BillChargeFieldsProps {
  charges: ChargeDraft[];
  onChange: (charges: ChargeDraft[]) => void;
  currency: string;
}

export const BillChargeFields: React.FC<BillChargeFieldsProps> = ({ charges, onChange, currency }) => (
  <div className="space-y-2">
    {charges.map((charge, index) => (
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(5rem,7rem)_auto] items-center gap-2" key={index}>
        <input className="input-base min-h-11 min-w-0" aria-label={`Charge ${index + 1} name`}
          placeholder="Charge name" required maxLength={60} value={charge.name}
          onChange={event => onChange(charges.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} />
        <input className="input-base min-h-11 min-w-0" aria-label={`Charge ${index + 1} amount`}
          placeholder={currency} type="number" inputMode="decimal" required min="0.01" max="999999" step="0.01" value={charge.amount}
          onChange={event => onChange(charges.map((row, i) => i === index ? { ...row, amount: event.target.value } : row))} />
        <button type="button" className="btn-secondary min-h-11 min-w-11 justify-center"
          aria-label={`Remove charge ${index + 1}`} onClick={() => onChange(charges.filter((_, i) => i !== index))}>
          <X size={17} aria-hidden="true" />
        </button>
      </div>
    ))}
    {charges.length < 8 && (
      <button type="button" className="btn-secondary min-h-11"
        onClick={() => onChange([...charges, { name: '', amount: '' }])}>
        <Plus size={16} aria-hidden="true" /> Add charge
      </button>
    )}
  </div>
);
