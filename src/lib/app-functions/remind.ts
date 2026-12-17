// The one-click reorder reminder. A buyer who has paid gets a link in their receipt; opening it shows a confirmation page, and pressing the button
// there schedules ONE email to that address in 30 days. Pressing is what proves the address is theirs: nothing is scheduled by a visitor typing an
// address, and opening the link alone (which mail scanners do) changes nothing. The link is signed so it only works for the order and address it was made for.
import { createHmac, timingSafeEqual } from 'crypto'

export const REMIND_AFTER_DAYS = 30
export const REMIND_AFTER_MS = REMIND_AFTER_DAYS * 86_400_000

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const norm = (email: string) => email.trim().toLowerCase()

/** The signing key is derived from the platform's own secret, so a link made here cannot be made by anyone else. Null when there is no secret. */
function keyFrom(secretHex: string | undefined): Buffer | null {
  if (!secretHex || secretHex.length < 32) return null
  return createHmac('sha256', Buffer.from(secretHex, 'hex')).update('app-reminder-link-v1').digest()
}

export function signRemind(orderId: string, email: string, secretHex: string | undefined): string | null {
  const key = keyFrom(secretHex)
  return key ? createHmac('sha256', key).update(`${orderId}|${norm(email)}`).digest('hex') : null
}

export function verifyRemind(orderId: string, email: string, token: string, secretHex: string | undefined): boolean {
  const want = signRemind(orderId, email, secretHex)
  if (!want || !token || token.length !== want.length) return false
  return timingSafeEqual(Buffer.from(token), Buffer.from(want))
}

export function remindUrl(appUrl: string, orderId: string, email: string, secretHex: string | undefined, action: 'remind' | 'cancel' = 'remind'): string | null {
  const t = signRemind(orderId, email, secretHex)
  if (!t) return null
  const q = new URLSearchParams({ o: orderId, e: norm(email), t, ...(action === 'cancel' ? { a: 'cancel' } : {}) })
  return `${appUrl.replace(/\/$/, '')}/api/app-fn/remind?${q.toString()}`
}

/** The small page behind the link. A form that posts back to the same address, so the click that matters is a real button press. */
export function remindPage(kind: 'ask' | 'cancel-ask' | 'done' | 'cancelled' | 'invalid', shop: string, action: string, fields: { o: string; e: string; t: string }): string {
  const s = esc((shop || 'the shop').slice(0, 60))
  const form = (label: string, a: string) => `<form method="post" action="${esc(action)}"><input type="hidden" name="o" value="${esc(fields.o)}"/><input type="hidden" name="e" value="${esc(fields.e)}"/><input type="hidden" name="t" value="${esc(fields.t)}"/><input type="hidden" name="a" value="${a}"/><button type="submit" style="margin-top:16px;padding:12px 20px;border:0;border-radius:8px;background:#0A0A0A;color:#fff;font-size:15px;cursor:pointer">${label}</button></form>`
  const body: Record<typeof kind, string> = {
    ask: `<h1>Remind me to reorder</h1><p>We will send one email to ${esc(fields.e)} in ${REMIND_AFTER_DAYS} days, from ${s}, with a link to order again. Nothing else.</p>${form('Yes, remind me once', 'remind')}`,
    'cancel-ask': `<h1>Cancel the reminder</h1><p>We will not send the reorder email to ${esc(fields.e)}.</p>${form('Cancel the reminder', 'cancel')}`,
    done: `<h1>Done</h1><p>One reminder is set for ${REMIND_AFTER_DAYS} days from now. You will not get any other email because of this.</p>${form('Changed my mind, cancel it', 'cancel')}`,
    cancelled: `<h1>Cancelled</h1><p>No reminder will be sent.</p>`,
    invalid: `<h1>This link does not work</h1><p>It may be incomplete or out of date.</p>`,
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="robots" content="noindex"/><title>Reorder reminder</title></head>
<body style="margin:0;padding:24px;background:#F4F4F5;font-family:Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#111827"><div style="max-width:440px;margin:40px auto;background:#fff;border-radius:8px;padding:28px"><style>h1{font-size:20px;margin:0 0 12px}p{font-size:14px;line-height:1.5;margin:0;color:#374151}</style>${body[kind]}</div></body></html>`
}

export function reminderEmail(shop: string, itemName: string, shopUrl: string | null): { subject: string; html: string; text: string } {
  const s = esc((shop || 'the shop').slice(0, 60))
  const item = esc(itemName.slice(0, 80))
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/></head><body style="margin:0;padding:24px;background:#F4F4F5;font-family:Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#fff;border-radius:8px"><tr><td style="padding:28px">
<p style="margin:0 0 6px;font-size:12px;color:#6B7280">${s}</p><h1 style="margin:0 0 12px;font-size:20px;color:#0A0A0A">Time to reorder?</h1>
<p style="margin:0;font-size:14px;color:#374151">You asked us to remind you, ${REMIND_AFTER_DAYS} days after you bought ${item}.</p>
${shopUrl ? `<p style="margin:16px 0 0"><a href="${esc(shopUrl)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0A0A0A;color:#fff;text-decoration:none;font-size:15px">Order again</a></p>` : ''}
<p style="margin:20px 0 0;font-size:12px;color:#9CA3AF">This is the one reminder you asked for, sent by WyberAi on behalf of ${s}. We will not email you about it again.</p>
</td></tr></table></body></html>`
  return { subject: `Time to reorder from ${shop || 'the shop'}?`, html, text: `You asked us to remind you, ${REMIND_AFTER_DAYS} days after you bought ${itemName}.\n${shopUrl ? `Order again: ${shopUrl}\n` : ''}This is the one reminder you asked for. We will not email you about it again.` }
}
