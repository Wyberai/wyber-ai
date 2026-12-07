// Connects the receipt emails to the platform's mail transport and the owner's account address. Kept apart from receipts.ts so that file stays pure.
import { sendEmail } from '@/lib/email/transport'
import { sendReceipts } from './receipts'
import { remindUrl } from './remind'
import type { OrderRow, ProjectRow } from './store'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com'
/* eslint-disable @typescript-eslint/no-explicit-any */
export function receiptSender(admin: { from: (t: string) => any }) {
  return async (order: OrderRow, project: ProjectRow, buyerEmail: string | null): Promise<void> => {
    const { data: owner } = await admin.from('profiles').select('email').eq('id', project.user_id).maybeSingle()
    await sendReceipts(order, buyerEmail, {
      ownerEmail: owner?.email ?? null, shop: project.name ?? '', projectId: project.id, appUrl: APP_URL,
      remindLink: project.published_url ? (id, email) => remindUrl(APP_URL, id, email, process.env.SECRETS_ENCRYPTION_KEY) : undefined,
      send: m => sendEmail({ from: 'WyberAi <hello@wyberai.com>', to: m.to, subject: m.subject, html: m.html, text: m.text }),
    })
  }
}
