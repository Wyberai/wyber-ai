// Server side of the sales desk: who is signed in, and reads that are already limited to what they may see.
// Every /desk page and /api/desk route starts with getDesk().

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin'
import { canSee, seesAll, type DeskActivity, type DeskLead, type DeskUser } from './rules'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Admin = { from: (table: string) => any }

export async function getDesk(): Promise<{ user: DeskUser; admin: Admin } | { user: null; admin: null }> {
  const no = { user: null, admin: null } as const
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  // An unconfirmed address proves nothing: anyone could type a colleague's email.
  if (!user?.email || !user.email_confirmed_at) return no
  const email = user.email.toLowerCase()
  const admin = createAdminClient() as Admin
  if (isAdminEmail(email)) return { user: { email, name: 'Admin', role: 'admin' }, admin }
  const { data } = await admin.from('sales_team').select('name, role, active').eq('email', email).maybeSingle()
  if (!data?.active) return no
  return { user: { email, name: data.name, role: data.role === 'lead' ? 'lead' : 'sdr' }, admin }
}

/** Every lead this person may see. The owner filter is applied in the query, not after it. */
export async function loadLeads(admin: Admin, user: DeskUser): Promise<DeskLead[]> {
  const out: DeskLead[] = []
  for (let from = 0; ; from += 1000) {
    let q = admin.from('crm_contacts').select('*')
    if (!seesAll(user)) q = q.eq('owner_email', user.email)
    const { data, error } = await q.order('created_at', { ascending: false }).range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as DeskLead[]))
    if (!data || data.length < 1000) return out
  }
}

export const isId = (id: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

/** One lead, or null when it does not exist or is not theirs. The two look the same from outside. */
export async function loadLead(admin: Admin, user: DeskUser, id: string): Promise<DeskLead | null> {
  if (!isId(id)) return null
  const { data, error } = await admin.from('crm_contacts').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data && canSee(user, data as DeskLead) ? (data as DeskLead) : null
}

export async function loadActivities(admin: Admin, leadId: string): Promise<DeskActivity[]> {
  const { data, error } = await admin.from('crm_activities').select('id, created_at, kind, summary, by, outcome, duration_min')
    .eq('contact_id', leadId).order('created_at', { ascending: false }).limit(200)
  if (error) throw new Error(error.message)
  return (data ?? []) as DeskActivity[]
}
