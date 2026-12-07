// A shop owner's orders as a spreadsheet file: their own copy of their records, to keep or give to an accountant.

export interface CsvOrder { id: string; created_at: string; paid_at: string | null; status: string; item_name: string; quantity: number; amount: number; currency: string; email: string | null; provider: string }

// A cell that starts like a formula is run as one by spreadsheet programs, and item names and buyer addresses are typed by other people.
const cell = (v: unknown): string => {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const STATUS: Record<string, string> = { paid: 'Paid', created: 'Not paid', failed: 'Failed', mismatch: 'Did not match price' }

export function ordersCsv(orders: CsvOrder[]): string {
  const head = ['Order', 'Created (UTC)', 'Paid (UTC)', 'Status', 'Item', 'Quantity', 'Total', 'Currency', 'Buyer email (as typed)', 'Provider']
  const rows = orders.map(o => [o.id, o.created_at, o.paid_at, STATUS[o.status] ?? o.status, o.item_name, o.quantity, (o.amount / 100).toFixed(2), o.currency, o.email, o.provider])
  // The leading mark makes Excel read rupee signs and Indian-language names correctly.
  return '﻿' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
