// Reads the owner's sign-in settings through their own Supabase connection. Only these three values leave this file: the
// settings also hold passwords and secrets, which are never passed on.
import { getProjectSupabase } from '@/lib/mcp/project-db'
import { getAuthConfig } from '@/lib/supabase-management'
import { setupSteps, type AuthSettings, type SetupStep } from '@/lib/setup-guide'

export async function readSetup(userId: string, projectId: string, appUrl: string | null, fallbackRef?: string): Promise<SetupStep[] | null> {
  let ref = fallbackRef
  let settings: AuthSettings | null = null
  try {
    const conn = await getProjectSupabase(userId, projectId)
    if (conn) {
      ref = conn.ref
      const all = await getAuthConfig(conn.token, conn.ref) as Record<string, unknown>
      settings = { site_url: String(all.site_url ?? ''), smtp_host: all.smtp_host ? 'set' : null, mailer_autoconfirm: all.mailer_autoconfirm === true }
    }
  } catch (e) {
    console.error('[setup-guide] could not read the sign-in settings:', e)
  }
  return ref ? setupSteps(ref, settings, appUrl) : null
}
