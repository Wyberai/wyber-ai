// Money for people: 1,250.00 in the right currency. A few currencies have no smaller unit (the yen has no sen), so their amounts are not divided.
const NO_MINOR = new Set(['JPY', 'KRW', 'VND', 'CLP', 'UGX', 'XAF', 'XOF', 'PYG', 'RWF', 'ISK'])

export function fmt(amount: number, currency: string): string {
  const unit = NO_MINOR.has(currency) ? 1 : 100
  try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: unit === 1 ? 0 : 2 }).format(amount / unit) }
  catch { return `${(amount / unit).toFixed(unit === 1 ? 0 : 2)} ${currency}` }
}
