// Emails sent when a payment is confirmed: a receipt to the buyer (when they gave an address) and a "you made a sale" note to the owner. They are
// sent only after the provider has confirmed the payment, never because a visitor asked, so the gateway cannot be used to send mail to someone else.
// Best effort: a failed send never changes the order.
import { money } from './buy-prompt'
import type { OrderRow } from './store'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const shell = (inner: string, footer: string) => `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:24px;background:#F4F4F5;font-family:Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#fff;border-radius:8px"><tr><td style="padding:28px">${inner}
<p style="margin:20px 0 0;font-size:12px;color:#9CA3AF">${footer}</p></td></tr></table></body></html>`

const line = (label: string, value: string) => `<tr><td style="padding:8px 12px 8px 0;color:#6B7280;font-size:13px;white-space:nowrap">${esc(label)}</td><td style="padding:8px 0;color:#111827;font-size:14px">${esc(value)}</td></tr>`

const short = (id: string) => id.slice(0, 8).toUpperCase()

export function buyerReceipt(order: OrderRow, shop: string, remindLink: string | null = null, invoiceLink: string | null = null): { subject: string; html: string; text: string } {
  const shopName = (shop || 'the shop').slice(0, 60)
  const total = money(order.amount, order.currency)
  const html = shell(
    `<p style="margin:0 0 6px;font-size:12px;color:#6B7280">${esc(shopName)}</p>
<h1 style="margin:0 0 16px;font-size:20px;color:#0A0A0A">Thank you. Your payment is confirmed.</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-top:1px solid #E5E7EB">${line('Item', `${order.quantity} × ${order.item_name}`)}${line('Total paid', total)}${line('Order', short(order.id))}</table>${invoiceLink ? `
<p style="margin:16px 0 0;font-size:13px"><a href="${esc(invoiceLink)}" style="color:#0369A1">View or print your invoice</a></p>` : ''}${remindLink ? `
<p style="margin:16px 0 0;font-size:13px;color:#374151">Want a nudge to order again? <a href="${esc(remindLink)}" style="color:#0369A1">Remind me once in 30 days</a>. Nothing is sent unless you press the button on the next page.</p>` : ''}`,
    `Sent by WyberAi on behalf of ${esc(shopName)} because a payment was made. Keep this email as your receipt.`)
  return { subject: `Receipt from ${shopName}: ${total}`, html, text: `Thank you. Your payment to ${shopName} is confirmed.\n${order.quantity} x ${order.item_name}\nTotal paid: ${total}\nOrder: ${short(order.id)}${invoiceLink ? `\n\nYour invoice: ${invoiceLink}` : ''}${remindLink ?`\n\nWant a nudge to order again? Remind me once in 30 days: ${remindLink}` : ''}` }
}

export function ownerSale(order: OrderRow, shop: string, projectId: string, appUrl: string): { subject: string; html: string; text: string } {
  const shopName = (shop || 'your shop').slice(0, 60)
  const total = money(order.amount, order.currency)
  const link = `${appUrl.replace(/\/$/, '')}/project/${encodeURIComponent(projectId)}`
  const html = shell(
    `<p style="margin:0 0 6px;font-size:12px;color:#6B7280">${esc(shopName)}</p>
<h1 style="margin:0 0 16px;font-size:20px;color:#0A0A0A">You made a sale: ${esc(total)}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-top:1px solid #E5E7EB">${line('Item', `${order.quantity} × ${order.item_name}`)}${line('Total', total)}${line('Buyer', order.email || 'No email given')}${line('Order', short(order.id))}</table>
<p style="margin:16px 0 0;font-size:13px;color:#374151">See every order in <a href="${esc(link)}" style="color:#0369A1">${esc(shopName)}</a>, then the Payments tab.</p>`,
    'Sent by WyberAi because a payment on your published app was confirmed by your payment provider.')
  return { subject: `Sale on ${shopName}: ${total}`, html, text: `You made a sale on ${shopName}.\n${order.quantity} x ${order.item_name}\nTotal: ${total}\nBuyer: ${order.email || 'no email given'}\nOrder: ${short(order.id)}` }
}

export interface ReceiptDeps {
  send: (m: { to: string; subject: string; html: string; text: string }) => Promise<unknown>
  ownerEmail: string | null
  shop: string
  projectId: string
  appUrl: string
  /** Makes the one-click reminder link for this order and address; null when links cannot be signed. */
  remindLink?: (orderId: string, email: string) => string | null
  /** The invoice for this sale, when one was issued. */
  invoiceLink?: string | null
}

/** Sends both emails; each is tried on its own so one failing does not stop the other. */
export async function sendReceipts(order: OrderRow, buyerEmail: string | null, d: ReceiptDeps): Promise<void> {
  const tasks: Promise<unknown>[] = []
  if (buyerEmail) tasks.push(d.send({ to: buyerEmail, ...buyerReceipt(order, d.shop, d.remindLink?.(order.id, buyerEmail) ?? null, d.invoiceLink ?? null) }))
  if (d.ownerEmail) tasks.push(d.send({ to: d.ownerEmail, ...ownerSale(order, d.shop, d.projectId, d.appUrl) }))
  await Promise.allSettled(tasks)
}
