// Accepting a team invite. An invite grants nothing until the person it was sent to accepts it, and accepting takes both:
//   - the signed link from the invite email (so knowing a project or invite id is not enough), and
//   - being signed in with the confirmed email address the invite was sent to (so a forwarded link is not enough).
// The link is an HMAC over the invite id and the time it was sent: nothing extra is stored, and sending the invite again
// makes the older link stop working.

import { createHmac, timingSafeEqual } from 'crypto'
import { internalSecret } from './internal-auth'

export const INVITE_DAYS = 7

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

export interface InviteUser { id: string; email?: string | null; email_confirmed_at?: string | null }

export function inviteToken(inviteId: string, invitedAt: string): string {
  const secret = internalSecret()
  if (!secret) return ''
  return createHmac('sha256', secret).update(`team-invite:${inviteId}:${new Date(invitedAt).getTime()}`).digest('hex')
}

export const invitePath = (inviteId: string, invitedAt: string): string => `/invite/${inviteId}/${inviteToken(inviteId, invitedAt)}`

function tokenMatches(token: string, expected: string): boolean {
  const a = Buffer.from(token)
  const b = Buffer.from(expected)
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b)
}

export type InviteCheck =
  | { ok: true; projectId: string; projectName: string; role: 'editor' | 'viewer'; accepted: boolean; invitedAt: string }
  | { ok: false; reason: 'invalid' | 'expired' | 'wrong-account' }

/** What this signed-in person may do with this invite link. Reads only. `db` must be the service-role client. */
export async function checkInvite(db: Db, user: InviteUser, inviteId: string, token: string, now = Date.now()): Promise<InviteCheck> {
  const invalid = { ok: false, reason: 'invalid' } as const
  const { data: row } = await db.from('project_collaborators')
    .select('id, project_id, owner_id, collaborator_email, collaborator_id, role, status, invited_at')
    .eq('id', inviteId).maybeSingle()
  if (!row || !tokenMatches(token, inviteToken(row.id, row.invited_at))) return invalid

  const { data: project } = await db.from('projects').select('id, user_id, name').eq('id', row.project_id).maybeSingle()
  // Only the project's owner can invite to it; a row naming anyone else as the owner is not an invite.
  if (!project || project.user_id !== row.owner_id) return invalid

  const email = (user.email ?? '').trim().toLowerCase()
  if (!email || !user.email_confirmed_at || email !== String(row.collaborator_email).trim().toLowerCase()) {
    return { ok: false, reason: 'wrong-account' }
  }

  const found = {
    ok: true as const, projectId: String(project.id), projectName: String(project.name || 'Untitled'),
    role: row.role === 'viewer' ? 'viewer' as const : 'editor' as const, invitedAt: String(row.invited_at),
  }
  if (row.status === 'accepted') return row.collaborator_id === user.id ? { ...found, accepted: true } : invalid
  if (row.status !== 'pending') return invalid
  if (now - new Date(row.invited_at).getTime() > INVITE_DAYS * 86_400_000) return { ok: false, reason: 'expired' }
  return { ...found, accepted: false }
}

export async function acceptInvite(db: Db, user: InviteUser, inviteId: string, token: string, now = Date.now()): Promise<InviteCheck> {
  const check = await checkInvite(db, user, inviteId, token, now)
  if (!check.ok || check.accepted) return check
  // The status and invited_at filters stop an invite that was removed, re-sent or taken in the meantime.
  const { data, error } = await db.from('project_collaborators')
    .update({ status: 'accepted', collaborator_id: user.id, accepted_at: new Date(now).toISOString() })
    .eq('id', inviteId).eq('status', 'pending').eq('invited_at', check.invitedAt)
    .select('id')
  if (error || !data?.length) return { ok: false, reason: 'invalid' }
  return { ...check, accepted: true }
}
