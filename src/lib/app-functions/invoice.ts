// Invoices for sales made through the gateway. The owner's prices are taken to INCLUDE tax, so nothing here changes what anyone is charged: the
// invoice only shows how much of the total was tax. The details are copied onto each invoice when it is issued, so later changes do not rewrite old ones.
// It does not work out which tax applies, split Indian GST into central and state parts, or file anything: the owner's accountant does that.
import { internalSecret, signParams, verifyParams } from '@/lib/internal-auth'
import { money } from './buy-prompt'
import { CONFIG_PATH } from './config'

export interface InvoiceSettings { businessName: string; address: string; taxId: string; taxName: string; taxRate: number }
export interface InvoiceData extends InvoiceSettings { itemName: string; quantity: number; total: number; net: number; tax: number; currency: string; buyerEmail: string | null; orderId: string; date: string }

/** Null means invoices are off. A string is what is wrong with what was typed. */
export function parseInvoiceSettings(raw: unknown): InvoiceSettings | null | string {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const businessName = String(r.businessName ?? '').trim()
  if (!businessName) return null
  const address = String(r.address ?? '').trim()
  const taxId = String(r.taxId ?? '').trim()
  const taxName = String(r.taxName ?? '').trim() || 'Tax'
  const taxRate = r.taxRate === undefined || r.taxRate === '' ? 0 : Number(r.taxRate)
  if (businessName.length > 120 || address.length > 400 || taxId.length > 40 || taxName.length > 20) return 'One of the invoice details is too long.'
  if (!address) return 'Add your business address for the invoice.'
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 50) return 'The tax rate must be between 0 and 50 percent.'
  if (taxRate > 0 && !taxId) return 'To show tax on an invoice, add your tax registration number.'
  return { businessName, address, taxId, taxName, taxRate }
}

export function readInvoiceSettings(files: Record<string, { content?: string } | string> | null | undefined): InvoiceSettings | null {
  const v = files?.[CONFIG_PATH]
  try {
    const s = parseInvoiceSettings(JSON.parse(typeof v === 'string' ? v : v?.content ?? '{}').invoice)
    return s && typeof s === 'object' ? s : null
  } catch { return null }
}

/** Tax already inside a total, in the smallest unit. The two parts always add up to the total. */
export function taxInside(total: number, ratePercent: number): { net: number; tax: number } {
  const tax = ratePercent > 0 ? Math.round((total * ratePercent) / (100 + ratePercent)) : 0
  return { net: total - tax, tax }
}

export function invoiceData(s: InvoiceSettings, order: { id: string; item_name: string; quantity: number; amount: number; currency: string }, buyerEmail: string | null, now: Date): InvoiceData {
  return { ...s, ...taxInside(order.amount, s.taxRate), total: order.amount, itemName: order.item_name, quantity: order.quantity, currency: order.currency, buyerEmail, orderId: order.id, date: now.toISOString().slice(0, 10) }
}

export const invoiceKey = (orderId: string) => (internalSecret() ? signParams({ orderId, use: 'invoice' }) : null)
export const validInvoiceKey = (orderId: string, key: string) => !!internalSecret() && verifyParams({ orderId, use: 'invoice' }, key)
export function invoiceUrl(appUrl: string, orderId: string): string | null {
  const t = invoiceKey(orderId)
  return t ? `${appUrl.replace(/\/$/, '')}/api/app-fn/invoice?o=${encodeURIComponent(orderId)}&t=${t}` : null
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function invoiceHtml(number: number, d: InvoiceData): string {
  const row = (a: string, b: string, strong = false) => `<tr><td style="padding:6px 0;color:#374151">${esc(a)}</td><td style="padding:6px 0;text-align:right${strong ? ';font-weight:700;color:#111827' : ''}">${esc(b)}</td></tr>`
  const title = d.taxRate > 0 ? 'Tax invoice' : 'Invoice'
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} ${number}</title>
<style>body{margin:0;padding:24px;background:#F4F4F5;font:14px/1.5 Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#111827}.sheet{max-width:620px;margin:0 auto;background:#fff;border-radius:8px;padding:36px}table{width:100%;border-collapse:collapse}@media print{body{background:#fff;padding:0}.sheet{border-radius:0}}</style></head><body><div class="sheet">
<h1 style="margin:0 0 4px;font-size:22px">${title}</h1><div style="color:#6B7280">No. ${number} · ${esc(d.date)}</div>
<div style="margin:20px 0;white-space:pre-line"><strong>${esc(d.businessName)}</strong>\n${esc(d.address)}${d.taxId ? `\n${esc(d.taxName)} registration: ${esc(d.taxId)}` : ''}</div>
${d.buyerEmail ? `<div style="margin:0 0 16px;color:#374151">Billed to: ${esc(d.buyerEmail)}</div>` : ''}
<table style="border-top:1px solid #E5E7EB">${row(`${d.quantity} × ${d.itemName}`, money(d.total, d.currency))}</table>
<table style="border-top:1px solid #E5E7EB;margin-top:8px">${d.taxRate > 0 ? row('Amount before tax', money(d.net, d.currency)) + row(`${d.taxName} ${d.taxRate}% (included)`, money(d.tax, d.currency)) : ''}${row('Total paid', money(d.total, d.currency), true)}</table>
<p style="margin:24px 0 0;font-size:12px;color:#9CA3AF">Order ${esc(d.orderId)}. Use your browser's Print to save this as a PDF.</p>
</div></body></html>`
}
