import type { BillCharge, BillTemplate } from '../types';

export const billPaperSizes: Record<BillTemplate['paper_size'], string> = {
  '58mm': 'Thermal · 58 mm',
  '80mm': 'Thermal · 80 mm',
  a4: 'Full page · A4',
};

export function billTotal(subtotal: number, tax: number, charges: BillCharge[]) {
  return Math.round((subtotal + tax + charges.reduce((sum, charge) => sum + charge.amount, 0)) * 100) / 100;
}

export function billTax(subtotal: number, rate: number) {
  return Math.round(Math.round(subtotal * 100) * Math.round(rate * 100) / 10000) / 100;
}
