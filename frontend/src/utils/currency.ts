const amountFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function getCurrencySymbol(symbol?: string) {
  const configured = symbol?.trim();
  return !configured || configured.includes('$') || /^(USD|INR)$/i.test(configured) ? '₹' : configured;
}

export function formatAmount(amount: number, symbol = '₹') {
  return `${symbol}${amountFormatter.format(amount)}`;
}
