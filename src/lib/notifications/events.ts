// Ringing the bell for the things a business owner needs to know about as they happen. Every function here is best effort and never throws:
// a failed notice must never break the payment, the form or the page that caused it. Server only.

import type { SupabaseClient } from '@supabase/supabase-js'
import { notify } from '@/lib/push'

type Db = SupabaseClient

interface OrderRow { id: string; project_id: string; item_name: string; quantity: number; amount: number; currency: string }

/** A payment settled by the checkout. Only money in and a payment that needs a person to look at it ring the bell: an abandoned checkout does not. */
export async function announceOrder(db: Db, orderId: string, status: 'paid' | 'failed' | 'mismatch'): Promise<void> {
  if (status === 'failed') return
  try {
    const { data: order } = await db.from('app_orders').select('id, project_id, item_name, quantity, amount, currency').eq('id', orderId).maybeSingle()
    const o = order as OrderRow | null
    if (!o) return
    const { data: project } = await db.from('projects').select('user_id, name').eq('id', o.project_id).maybeSingle()
    if (!project?.user_id) return
    await notify(db, project.user_id as string, status === 'paid' ? 'payment_received' : 'payment_check', { projectId: o.project_id, projectName: project.name ?? null, item: o.item_name, quantity: o.quantity, amount: o.amount, currency: o.currency })
  } catch (e) { console.error('[notice] order', String(e).slice(0, 200)) }
}

/** A subscription that was cancelled or could not be charged. */
export async function announceSubscription(db: Db, subscriptionId: string, status: 'cancelled' | 'past_due'): Promise<void> {
  try {
    const { data: sub } = await db.from('app_subscriptions').select('project_id, item_name').eq('id', subscriptionId).maybeSingle()
    if (!sub) return
    const { data: project } = await db.from('projects').select('user_id, name').eq('id', sub.project_id as string).maybeSingle()
    if (!project?.user_id) return
    await notify(db, project.user_id as string, status === 'cancelled' ? 'subscription_cancelled' : 'subscription_past_due', { projectId: sub.project_id, projectName: project.name ?? null, item: sub.item_name })
  } catch (e) { console.error('[notice] subscription', String(e).slice(0, 200)) }
}

const WINDOW_MS = 30 * 60_000

/** A visitor sent a form. Several in a short time fold into one notice that counts them, so a busy hour is one line, not fifty. */
export async function announceEnquiry(db: Db, ownerId: string, projectId: string, projectName: string | null): Promise<void> {
  try {
    const { data: recent } = await db.from('notifications').select('id, payload, created_at').eq('user_id', ownerId).eq('type', 'new_enquiry').eq('read', false).order('created_at', { ascending: false }).limit(10)
    const now = Date.now()
    const same = (recent ?? []).find(r => (r.payload as Record<string, unknown> | null)?.projectId === projectId && now - Date.parse(r.created_at as string) < WINDOW_MS)
    if (same) {
      const p = same.payload as Record<string, unknown>
      await db.from('notifications').update({ payload: { ...p, count: Number(p.count ?? 1) + 1 } }).eq('id', same.id)
      return
    }
    await notify(db, ownerId, 'new_enquiry', { projectId, projectName, count: 1 })
  } catch (e) { console.error('[notice] enquiry', String(e).slice(0, 200)) }
}
