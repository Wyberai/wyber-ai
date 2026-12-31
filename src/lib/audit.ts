// Who did what to a project. Off unless AUDIT_LOG=on, and needs migration 20261231100000_project_audit. Writing the log never
// stops the thing being logged: a failure here is noted and passed over.
import { createServiceClient } from '@/lib/supabase/server'

export const auditOn = () => process.env.AUDIT_LOG === 'on'

export type AuditAction = 'data.edit' | 'publish' | 'unpublish' | 'collaborator.invite' | 'collaborator.remove'

export const AUDIT_WORDS: Record<AuditAction, string> = {
  'data.edit': 'Changed a value in the database',
  publish: 'Published the app',
  unpublish: 'Took the app offline',
  'collaborator.invite': 'Invited a collaborator',
  'collaborator.remove': 'Removed a collaborator',
}

export async function recordAudit(projectId: string, actorId: string, action: AuditAction, detail: Record<string, string> = {}) {
  if (!auditOn()) return
  try {
    const { error } = await createServiceClient().from('project_audit').insert({ project_id: projectId, actor_id: actorId, action, detail })
    if (error) console.error('[audit]', error.message)
  } catch (e) {
    console.error('[audit]', e instanceof Error ? e.message : e)
  }
}
