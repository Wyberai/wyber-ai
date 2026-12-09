// Who may change whose role. The capability table says an admin may change roles and remove members; it did not say an admin may not
// touch an owner, make themselves one, or leave a team with no owner. These three rules close that.
import type { OrgRole } from './rbac'

export interface MemberChange {
  /** The role of the person making the change. */
  actor: OrgRole
  /** The current role of the person being changed, or null if they are not a member yet. */
  target: OrgRole | null
  /** The role they will have afterwards, or null when they are being removed. */
  newRole: OrgRole | null
  /** How many owners the team has right now. */
  owners: number
}

export function memberChangeRefusal({ actor, target, newRole, owners }: MemberChange): { status: 403 | 409; error: string } | null {
  if (target === 'owner' && actor !== 'owner') return { status: 403, error: 'Only an owner can change or remove an owner.' }
  if (newRole === 'owner' && actor !== 'owner') return { status: 403, error: 'Only an owner can make someone an owner.' }
  if (target === 'owner' && newRole !== 'owner' && owners <= 1) return { status: 409, error: 'A team needs at least one owner. Make someone else an owner first.' }
  return null
}

type Db = { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

export async function countOwners(db: Db, orgId: string): Promise<number> {
  const { data } = await db.from('organization_members').select('id').eq('org_id', orgId).eq('role', 'owner')
  return Array.isArray(data) ? data.length : 0
}
