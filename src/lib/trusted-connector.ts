// A project connection (the owner's database, keys and so on) is only used when whoever saved it may change that project.
// The server reads these with the service role and mostly looks them up by project, so without this check a row planted
// by a stranger would be used as if it were the owner's. The database now refuses such rows too
// (supabase/migrations/20261201000000_connector_write_rule.sql); this also covers rows saved before that rule.

import { canEditProject } from './project-access'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

/** The connection for this project and service, or null when there is none or it cannot be trusted. Service role only. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function trustedConnector<T = any>(db: Db, projectId: string, service: string, columns: string): Promise<T | null> {
  const { data } = await db.from('project_connectors').select(`${columns}, user_id`).eq('project_id', projectId).eq('service', service).maybeSingle()
  if (!data) return null
  if (!data.user_id || !(await canEditProject(db, data.user_id, projectId))) {
    console.warn(`[connectors] ignored a ${service} connection on project ${projectId}: saved by an account that cannot change it`)
    return null
  }
  return data as T
}

/**
 * Removes an untrusted connection that is occupying this project's slot, so that someone who may change the project can
 * save their own. Does nothing unless the caller may change the project, and never removes a trusted row.
 */
export async function clearUntrustedConnector(db: Db, projectId: string, service: string, callerId: string): Promise<boolean> {
  if (!(await canEditProject(db, callerId, projectId))) return false
  const { data } = await db.from('project_connectors').select('id, user_id').eq('project_id', projectId).eq('service', service).maybeSingle()
  if (!data || (data.user_id && (await canEditProject(db, data.user_id, projectId)))) return false
  console.warn(`[connectors] removing an untrusted ${service} connection on project ${projectId}`)
  await db.from('project_connectors').delete().eq('id', data.id)
  return true
}
