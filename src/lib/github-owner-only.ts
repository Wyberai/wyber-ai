// GitHub works only for the project's owner: pushes use the connected account of the person asking, into the repository
// saved on the project. Everyone else who can open the project is told so, instead of being offered "Connect GitHub"
// and then refused. Server only.

import { isAdminEmail } from './admin'
import { projectRole } from './project-access'

export const GITHUB_OWNER_ONLY_MESSAGE =
  'Only the project owner can use GitHub for this project. The owner’s GitHub connection is not shared with anyone else. Ask the owner to push it to GitHub.'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

/**
 * True when the caller can see this project but does not own it. False for the owner, for an unknown id, and for someone
 * with no access to a private project, so that this answer never reveals that a private project exists.
 */
export async function githubIsOwnerOnly(db: Db, user: { id: string; email?: string | null }, projectId: string): Promise<boolean> {
  const { data: project } = await db.from('projects').select('user_id, is_public').eq('id', projectId).maybeSingle()
  if (!project || project.user_id === user.id) return false
  if (project.is_public || isAdminEmail(user.email ?? undefined)) return true
  return (await projectRole(db, user.id, projectId)).role !== null
}
