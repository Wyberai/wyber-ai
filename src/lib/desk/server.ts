// Server side of the sales desk: who is signed in, and reads that are already limited to what they may see.
// Every /desk page and /api/desk route starts with getDesk().

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin'
import { canSee, seesAll, type DeskActivity, type DeskLead, type DeskUser } from './rules'
import type { WorkRow } from './work'
import type { CallStats } from './dialer'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Admin = { from: (table: string) => any }

type Member = { name: string; role: DeskUser['role'] }

/** Who this address is on the desk: an admin, someone on the team who is switched on, or nobody. */
export async function deskMember(admin: Admin, email: string): Promise<Member | null> {
  if (isAdminEmail(email)) return { name: 'Admin', role: 'admin' }
  const { data } = await admin.from('sales_team').select('name, role, active').eq('email', email).maybeSingle()
  return data?.active ? { name: data.name, role: data.role === 'lead' ? 'lead' : 'sdr' } : null
}

export async function getDesk(): Promise<{ user: DeskUser; admin: Admin } | { user: null; admin: null }> {
  const no = { user: null, admin: null } as const
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  // An unconfirmed address proves nothing: anyone could type a colleague's email.
  if (!user?.email || !user.email_confirmed_at) return no
  // Staff come in through Google only, so switching off their Google account shuts them out too.
  if (!(await signedInWithGoogle(supabase, user))) return no
  const email = user.email.toLowerCase()
  const admin = createAdminClient() as Admin
  const member = await deskMember(admin, email)
  return member ? { user: { email, ...member }, admin } : no
}

/** This session came from "Continue with Google", not a password or an emailed code. */
async function signedInWithGoogle(supabase: Awaited<ReturnType<typeof createClient>>, user: { app_metadata?: { providers?: string[] } }): Promise<boolean> {
  if (!user.app_metadata?.providers?.includes('google')) return false
  const { data } = await supabase.auth.getClaims()
  const amr = (data?.claims?.amr ?? []) as ({ method?: string } | string)[]
  return amr.some(m => (typeof m === 'string' ? m : m.method) === 'oauth')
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

/** How many times each of these leads has been called. Asked in batches so a long list stays inside URL limits. */
export async function loadTries(admin: Admin, ids: string[]): Promise<Map<string, number>> {
  const tries = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 200) {
    const batch = ids.slice(i, i + 200)
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from('crm_activities').select('contact_id').eq('kind', 'call').in('contact_id', batch).order('id', { ascending: true }).range(from, from + 999)
      if (error) throw new Error(error.message)
      for (const a of (data ?? []) as { contact_id: string }[]) tries.set(a.contact_id, (tries.get(a.contact_id) ?? 0) + 1)
      if (!data || data.length < 1000) break
    }
  }
  return tries
}

/** Per lead: how often it was called, today and in all, and how the last call went. */
export async function loadCallStats(admin: Admin, ids: string[], now: Date = new Date()): Promise<Map<string, CallStats>> {
  const out = new Map<string, CallStats>()
  const dayAgo = now.getTime() - 18 * 3600_000
  for (let i = 0; i < ids.length; i += 200) {
    const batch = ids.slice(i, i + 200)
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from('crm_activities').select('contact_id, created_at, outcome').eq('kind', 'call').in('contact_id', batch).order('id', { ascending: true }).range(from, from + 999)
      if (error) throw new Error(error.message)
      for (const a of (data ?? []) as { contact_id: string; created_at: string; outcome: string | null }[]) {
        const s = out.get(a.contact_id) ?? { tries: 0, today: 0, lastAt: null, lastOutcome: null }
        s.tries++
        // "Today" is the last 18 hours, so it needs no time zone and still spans a working day.
        if (new Date(a.created_at).getTime() > dayAgo) s.today++
        if (!s.lastAt || a.created_at > s.lastAt) { s.lastAt = a.created_at; s.lastOutcome = a.outcome }
        out.set(a.contact_id, s)
      }
      if (!data || data.length < 1000) break
    }
  }
  return out
}

/** The active people on the sales team. */
export async function loadTeam(admin: Admin): Promise<{ email: string; name: string }[]> {
  const { data, error } = await admin.from('sales_team').select('email, name, active').eq('active', true).order('name', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []) as { email: string; name: string }[]
}

/** Calls and stage moves of the last `days` days, for the reports. The note text stays on the server. */
export async function loadWork(admin: Admin, days: number): Promise<WorkRow[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString()
  const out: WorkRow[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('crm_activities').select('by, kind, created_at, outcome, duration_min, contact_id, summary')
      .gte('created_at', since).order('id', { ascending: true }).range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const { summary, ...r } of (data ?? []) as (Omit<WorkRow, 'booked'> & { summary: string | null })[]) {
      // Both the call log and the pipeline board write a move as "Stage: from → to".
      const booked = /Stage: [^·]*→ Meeting booked/.test(summary ?? '')
      if (r.kind === 'call' || booked) out.push({ ...r, booked })
    }
    if (!data || data.length < 1000) return out
  }
}
