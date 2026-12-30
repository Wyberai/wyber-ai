// Who is on the team, who is working now, and telling the team leads something.

import { isAdminEmail } from '@/lib/admin'
import { sendDeskNotice } from '@/lib/email'
import { MARKETS } from './dialer'
import type { Admin } from './server'

export interface Member { email: string; name: string; role: string; active?: boolean; away?: boolean; timezone?: string | null; work_start?: number | null; work_end?: number | null }

export const loadMembers = async (admin: Admin): Promise<Member[]> => ((await admin.from('sales_team').select('*')).data ?? []) as Member[]

/** The owner, if they can still be told about their leads: null once someone is switched off or removed. */
export function holder(email: string | null, all: Member[]): string | null {
  if (!email) return null
  const m = all.find(x => x.email === email)
  if (m) return m.active === false ? null : email
  return isAdminEmail(email) ? email : null
}

/** At work now: not on leave, and inside their hours when those are set. */
export function onDuty(m: Member, now: Date): boolean {
  if (m.away) return false
  if (!m.timezone) return true
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: m.timezone, weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(p => [p.type, p.value]))
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)
  const days = Object.values(MARKETS).find(w => w.tz === m.timezone)?.days ?? [1, 2, 3, 4, 5]
  const hour = Number(parts.hour)
  return days.includes(day) && hour >= (m.work_start ?? 9) && hour < (m.work_end ?? 18)
}

/** Who may be given something new: those working now, else those not on leave, else anyone. */
export function available<T extends Member>(team: T[], now: Date): T[] {
  const now_ = team.filter(m => onDuty(m, now))
  if (now_.length) return now_
  const here = team.filter(m => !m.away)
  return here.length ? here : team
}

interface About { id: string; name: string; company: string | null; phone: string | null; email: string | null }

/** Email every active team lead, or the company inbox when there is none. Never throws. */
export async function tellLeads(admin: Admin, lead: About, subject: string, line: string): Promise<void> {
  const to: (string | null)[] = (await loadMembers(admin)).filter(m => m.role === 'lead' && m.active !== false).map(m => m.email)
  for (const email of to.length ? to : [null]) {
    await sendDeskNotice(email, { id: lead.id, name: lead.name, company: lead.company, phone: lead.phone, email: lead.email, subject, line })
      .catch(e => console.error('[desk/team] notice failed:', e instanceof Error ? e.message : e))
  }
}
