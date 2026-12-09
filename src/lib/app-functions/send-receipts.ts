// Connects the receipt emails to the platform's mail transport and the owner's account address. Kept apart from receipts.ts so that file stays pure.
import { sendEmail } from '@/lib/email/transport'
import { sendReceipts } from './receipts'
import { remindUrl } from './remind'
import { invoiceData, invoiceUrl, readInvoiceSettings } from './invoice'
import type { OrderRow, ProjectRow } from './store'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com'
/* eslint-disable @typescript-eslint/no-explicit-any */
export function receiptSender(admin: { from: (t: string) => any; rpc: (name: string, args: Record<string, unknown>) => any }) {
  return async (order: OrderRow, project: ProjectRow, buyerEmail: string | null): Promise<void> => {
    const { data: owner } = await admin.from('profiles').select('email').eq('id', project.user_id).maybeSingle()
    // The invoice is numbered now, once, whether or not there is an address to email it to. Dodo is the legal seller for its sales and issues its own.
    let invoiceLink: string | null = null
    const settings = order.provider !== 'dodo' ? readInvoiceSettings(project.files as Record<string, { content?: string }>) : null
    if (settings) {
      const { error } = await admin.rpc('issue_invoice', { p_project: project.id, p_order: order.id, p_data: invoiceData(settings, order, buyerEmail, new Date()) })
      if (error) console.error('[app-fn] invoice not issued:', error.message)
      else invoiceLink = invoiceUrl(APP_URL, order.id)
    }
    await sendReceipts(order, buyerEmail, {
      invoiceLink,
      ownerEmail: owner?.email ?? null, shop: project.name ?? '', projectId: project.id, appUrl: APP_URL,
      remindLink: project.published_url ? (id, email) => remindUrl(APP_URL, id, email, process.env.SECRETS_ENCRYPTION_KEY) : undefined,
      send: m => sendEmail({ from: 'WyberAi <hello@wyberai.com>', to: m.to, subject: m.subject, html: m.html, text: m.text }),
    })
  }
}
