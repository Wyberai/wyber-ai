// Plain notices shown after an app goes live, for the two ways a generated app most often looks finished and is not: a shop that takes no money,
// and an app that forgets what people enter. They never stop a publish. They say what a visitor will meet, and where to fix it.
import { paymentsReadiness } from './dev-actions/payments-ready'
import { shouldOfferDatabase } from './data-mode'
import { hasNoContact } from './site-contact'

type FileVal = { content?: string } | string

export interface PublishNotice { id: string; text: string; fixIn?: 'payments' | 'database' }

// Only the payment findings that mean a visitor will not be able to pay, or will be asked for what they should not be.
const PAYMENT_NOTICES: Record<string, string> = {
  'fake-payment-success': 'A Pay button on your site shows "paid" without taking any money.',
  'collects-card-details': 'Your site asks visitors to type a card number. It cannot charge it, and card details should never be typed into your own app.',
  'no-real-payment': 'Your site shows prices and Buy buttons, but nobody can actually pay yet.',
  'gateway-not-connected': 'Your Buy buttons are on the site, but payments are not connected, so they will fail.',
  'buy-unknown-item': 'Some Buy buttons point at items that are not in your price list, so they will fail.',
  'payments-detached': 'This copy of the project is not connected to payments, so its Buy buttons will fail.',
  'client-missing': 'The payment file is missing from the project, so the Buy buttons will fail.',
}

export function publishNotices(name: string, files: Record<string, FileVal>, hasDatabase: boolean): PublishNotice[] {
  const out: PublishNotice[] = []
  try {
    const pay = paymentsReadiness({ name, files: files as never, publishedUrl: null })
    for (const f of pay.findings) if (PAYMENT_NOTICES[f.id] && !out.some(o => o.id === f.id)) out.push({ id: f.id, text: PAYMENT_NOTICES[f.id], fixIn: 'payments' })
  } catch { /* a notice must never get in the way of a publish */ }
  try {
    if (hasNoContact(files)) out.push({ id: 'no-contact', text: 'Visitors cannot contact you: the enquiry form stays hidden until your WhatsApp number or email is added.' })
  } catch { /* same */ }
  try {
    if (shouldOfferDatabase(files as never, hasDatabase).offer) out.push({ id: 'data-not-saved', text: 'People will be able to enter information, but it is only kept in their own browser. It is not saved for you or shared between people.', fixIn: 'database' })
  } catch { /* same */ }
  return out.slice(0, 4)
}
