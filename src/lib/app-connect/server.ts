// The real database, Composio and email behind the handler. Server only.
import { Composio } from '@composio/core'
import { withTimeout } from '@/lib/composio-safe'
import { sendEmail } from '@/lib/email/transport'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { readChoices, destination, FORMS_SERVICE, type DestinationId, type Job } from './destinations'
import type { FormsStore } from './handler'

type Db = { from: (table: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

export const formsStore = (db: Db): FormsStore => ({
  async project(id) {
    const { data } = await db.from('projects').select('id, user_id, name, is_public, published_url').eq('id', id).maybeSingle()
    return data ?? null
  },
  async choices(projectId, ownerId) {
    const { data } = await db.from('project_connectors').select('config').eq('project_id', projectId).eq('user_id', ownerId).eq('service', FORMS_SERVICE).maybeSingle()
    return readChoices(data?.config)
  },
  async ownerEmail(ownerId) {
    const { data } = await db.from('profiles').select('email').eq('id', ownerId).maybeSingle()
    return data?.email ?? ''
  },
})

const composio = () => {
  const apiKey = process.env.COMPOSIO_API_KEY
  if (!apiKey) throw new Error('Sign-in connections are not configured.')
  return new Composio({ apiKey })
}

/** Runs one action on the owner's own signed-in account. Composio renews the sign-in itself. */
export async function runJob(ownerId: string, job: Job): Promise<void> {
  const result = await withTimeout(composio().tools.execute(job.action, { userId: ownerId, arguments: job.arguments, dangerouslySkipVersionCheck: true }), 25_000) as { successful?: boolean; error?: unknown }
  if (result && result.successful === false) throw new Error(String(result.error ?? 'The service refused it.').slice(0, 200))
}

/** Which of the owner's sign-ins are working now, by toolkit name. */
export async function activeToolkits(ownerId: string): Promise<Set<string>> {
  const accounts = await withTimeout(composio().connectedAccounts.list({ userIds: [ownerId] }), 15_000)
  return new Set((accounts.items ?? []).filter((a: { status?: string }) => a.status === 'ACTIVE').map((a: { toolkit?: { slug?: string } }) => String(a.toolkit?.slug ?? '').toLowerCase()))
}

/** At most one email in three days for the same broken connection. */
export async function tellOwner(db: Db, ownerId: string, projectId: string, id: DestinationId, why: string): Promise<boolean> {
  console.error('[forms] destination failed', projectId, id, why.slice(0, 200))
  if (!(await rateLimitDb(`forms:broken:${projectId}:${id}`, 1, 3 * 24 * 60 * 60_000)).allowed) return false
  const { data } = await db.from('profiles').select('email').eq('id', ownerId).maybeSingle()
  if (!data?.email) return false
  const name = destination(id)?.name ?? id
  const link = `${process.env.NEXT_PUBLIC_APP_URL ?? 'https://wyberai.com'}/project/${projectId}`
  await sendEmail({
    from: 'WyberAi <hello@wyberai.com>', to: data.email,
    subject: `Reconnect ${name}: new entries are not arriving`,
    text: `Entries from your app are not reaching ${name}.\n\nOpen your project, press Business plugins, choose ${name} and sign in again:\n${link}\n`,
  })
  return true
}
