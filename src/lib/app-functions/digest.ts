// The weekly sales summary: one email to each shop owner covering the last seven days of their published apps. It is sent by a schedule, to the
// owner's own account address, and nothing a visitor does can trigger it, so it cannot be used to send mail to anyone else.
import { money } from './buy-prompt'

export interface DigestOrder { project_id: string; item_name: string; quantity: number; amount: number; currency: string; status: 'paid' | 'mismatch' | string }
export interface ShopSummary { projectId: string; name: string; sales: number; unconfirmed: number; byCurrency: { currency: string; total: number }[]; top: { item: string; units: number }[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Totals per shop. Only paid orders count as sales; a payment that did not match the price is reported separately, never added to the total. */
export function summarise(orders: DigestOrder[], names: Record<string, string>): ShopSummary[] {
  const byShop = new Map<string, DigestOrder[]>()
  for (const o of orders) byShop.set(o.project_id, [...(byShop.get(o.project_id) ?? []), o])
  const out: ShopSummary[] = []
  for (const [projectId, list] of byShop) {
    const paid = list.filter(o => o.status === 'paid')
    const unconfirmed = list.filter(o => o.status === 'mismatch').length
    if (!paid.length && !unconfirmed) continue
    const totals = new Map<string, number>()
    const units = new Map<string, number>()
    for (const o of paid) { totals.set(o.currency, (totals.get(o.currency) ?? 0) + o.amount); units.set(o.item_name, (units.get(o.item_name) ?? 0) + o.quantity) }
    out.push({
      projectId, name: names[projectId] || 'Your shop', sales: paid.length, unconfirmed,
      byCurrency: [...totals].map(([currency, total]) => ({ currency, total })),
      top: [...units].map(([item, n]) => ({ item, units: n })).sort((a, b) => b.units - a.units).slice(0, 3),
    })
  }
  return out.sort((a, b) => b.sales - a.sales)
}

export function digestEmail(shops: ShopSummary[], appUrl: string): { subject: string; html: string; text: string } {
  const totalSales = shops.reduce((n, s) => n + s.sales, 0)
  const rows = shops.map(s => {
    const total = s.byCurrency.map(t => money(t.total, t.currency)).join(' + ') || '0'
    const top = s.top.map(t => `${t.units} × ${t.item}`).join(', ')
    const link = `${appUrl.replace(/\/$/, '')}/project/${encodeURIComponent(s.projectId)}`
    return `<tr><td style="padding:14px 0;border-top:1px solid #E5E7EB"><div style="font-size:15px;font-weight:600;color:#111827"><a href="${esc(link)}" style="color:#0369A1;text-decoration:none">${esc(s.name)}</a></div>
<div style="font-size:14px;color:#111827;margin-top:4px">${s.sales} sale${s.sales === 1 ? '' : 's'}${s.byCurrency.length ? `, ${esc(total)}` : ''}</div>
${top ? `<div style="font-size:13px;color:#6B7280;margin-top:2px">Best sellers: ${esc(top)}</div>` : ''}
${s.unconfirmed ? `<div style="font-size:13px;color:#B45309;margin-top:6px">${s.unconfirmed} payment${s.unconfirmed === 1 ? '' : 's'} did not match the price and ${s.unconfirmed === 1 ? 'was' : 'were'} not counted. Check ${s.unconfirmed === 1 ? 'it' : 'them'} in your payment provider's dashboard.</div>` : ''}</td></tr>`
  }).join('')
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:24px;background:#F4F4F5;font-family:Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#fff;border-radius:8px"><tr><td style="padding:28px">
<h1 style="margin:0 0 4px;font-size:20px;color:#0A0A0A">Your week in sales</h1>
<p style="margin:0 0 12px;font-size:13px;color:#6B7280">The last seven days, from the apps you have published.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%">${rows}</table>
<p style="margin:20px 0 0;font-size:12px;color:#9CA3AF">Sent by WyberAi every Monday because payments are connected on a published app. Totals count only payments your provider confirmed.</p>
</td></tr></table></body></html>`
  const text = ['Your week in sales (last seven days)', '', ...shops.map(s => `${s.name}: ${s.sales} sale${s.sales === 1 ? '' : 's'}${s.byCurrency.length ? ', ' + s.byCurrency.map(t => money(t.total, t.currency)).join(' + ') : ''}${s.unconfirmed ? ` (${s.unconfirmed} unmatched, not counted)` : ''}`)].join('\n')
  return { subject: `Your week in sales: ${totalSales} sale${totalSales === 1 ? '' : 's'}`, html, text }
}
