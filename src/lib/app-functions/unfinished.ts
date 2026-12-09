// The daily "unfinished checkouts" reminder: one email to a shop owner listing orders a visitor started yesterday and did not complete, so the owner can
// follow up. It goes to the owner's own account address only. It is deliberately NOT sent to the visitor: the address on an order is typed by whoever
// is using the page and nothing proves it is theirs, so a reminder to it could be used to send mail to a stranger.
//
// Each order falls into exactly one daily window (created between 48 and 24 hours before the run), so no extra column is needed to remember what was
// already reported.
import { money } from './buy-prompt'

export interface OpenOrder { id: string; project_id: string; item_name: string; quantity: number; amount: number; currency: string; email: string | null; status: string; created_at: string }
export interface ShopOpen { projectId: string; name: string; total: number; orders: OpenOrder[] }

export const WINDOW_MS = 86_400_000
export const SHOWN_PER_SHOP = 10

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The bounds of the window an order must fall in: from 48 hours ago up to, not including, 24 hours ago. */
export function windowFor(now: number): { from: string; to: string } {
  return { from: new Date(now - 2 * WINDOW_MS).toISOString(), to: new Date(now - WINDOW_MS).toISOString() }
}

/** Group by shop. Only orders still waiting for payment, or whose payment failed, count; paid and mismatched orders are never reminders. */
export function groupOpen(orders: OpenOrder[], names: Record<string, string>): ShopOpen[] {
  const by = new Map<string, OpenOrder[]>()
  for (const o of orders) {
    if (o.status !== 'created' && o.status !== 'failed') continue
    by.set(o.project_id, [...(by.get(o.project_id) ?? []), o])
  }
  return [...by].map(([projectId, list]) => ({ projectId, name: names[projectId] || 'Your shop', total: list.length, orders: list.slice(0, SHOWN_PER_SHOP) })).sort((a, b) => b.total - a.total)
}

export function unfinishedEmail(shops: ShopOpen[], appUrl: string): { subject: string; html: string; text: string } {
  const n = shops.reduce((s, x) => s + x.total, 0)
  const rows = shops.map(s => {
    const link = `${appUrl.replace(/\/$/, '')}/project/${encodeURIComponent(s.projectId)}`
    const list = s.orders.map(o => `<li style="margin:4px 0;font-size:13px;color:#374151">${o.quantity} × ${esc(o.item_name)}, ${esc(money(o.amount, o.currency))}${o.status === 'failed' ? ' (payment failed)' : ''}${o.email ? `, address given: ${esc(o.email)}` : ', no address given'}</li>`).join('')
    return `<tr><td style="padding:14px 0;border-top:1px solid #E5E7EB"><div style="font-size:15px;font-weight:600"><a href="${esc(link)}" style="color:#0369A1;text-decoration:none">${esc(s.name)}</a></div>
<div style="font-size:14px;color:#111827;margin:4px 0">${s.total} checkout${s.total === 1 ? '' : 's'} not completed</div><ul style="margin:6px 0 0;padding-left:18px">${list}</ul>${s.total > s.orders.length ? `<div style="font-size:12px;color:#6B7280;margin-top:4px">and ${s.total - s.orders.length} more in the Payments tab</div>` : ''}</td></tr>`
  }).join('')
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:24px;background:#F4F4F5;font-family:Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#fff;border-radius:8px"><tr><td style="padding:28px">
<h1 style="margin:0 0 4px;font-size:20px;color:#0A0A0A">Checkouts that were not finished</h1>
<p style="margin:0 0 12px;font-size:13px;color:#6B7280">Started yesterday and not paid. Some people only look; some are worth a message.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%">${rows}</table>
<p style="margin:20px 0 0;font-size:12px;color:#9CA3AF">Sent by WyberAi to you only, because payments are connected on a published app. The address on an order is typed by the visitor and is not checked, and we do not email visitors for you. Turn these emails off in your account email settings.</p>
</td></tr></table></body></html>`
  const text = ['Checkouts that were not finished (started yesterday, not paid)', '', ...shops.map(s => `${s.name}: ${s.total} not completed`)].join('\n')
  return { subject: `${n} checkout${n === 1 ? '' : 's'} not finished`, html, text }
}
