// The one place an action is run and charged, shared by the editor route and the MCP tools so the rules cannot drift:
// the project is read for its owner only, the address looked at is the one WyberAi published, and credits are charged
// only after a result exists, so a failed run costs nothing.
import Anthropic from '@anthropic-ai/sdk'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING, CODE_MODEL } from '@/lib/models'
import { actionById } from './registry'
import { runAction } from './run'
import type { Generate } from './ai-actions'
import type { Browse } from './browser-run'
import type { ActionResult, ProjectFiles } from './types'

const client = createAnthropic('app/api/dev-actions', { apiKey: process.env.ANTHROPIC_API_KEY ?? 'placeholder' })

export const generate: Generate = async ({ system, user, schema, model, maxTokens }) => {
  const res = await client.messages.create({
    model: model === 'code' ? CODE_MODEL : CHEAP_MODEL,
    ...(model === 'cheap' ? { thinking: CHEAP_THINKING } : {}),
    max_tokens: maxTokens,
    system,
    output_config: { format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: user }],
  })
  const text = res.content.find((b): b is Anthropic.TextBlock => b.type === 'text')?.text
  if (!text) throw new Error('The AI service returned nothing.')
  return JSON.parse(text)
}

/** Our own messages are written for people. A service's error text (status codes, JSON, request ids) is not. */
export function plainError(e: unknown): string {
  const message = e instanceof Error ? e.message : ''
  const technical = !message || /^d{3}|[{}]|request_id|invalid_request|ECONN|fetch failed|Unexpected token|JSON/.test(message)
  return technical ? 'This check could not run just now. You have not been charged. Please try again.' : message
}

export type ExecOutcome =
  | { ok: true; status: 200; result: ActionResult; cost: number; creditsRemaining: number }
  | { ok: false; status: number; body: Record<string, unknown> }

/** Run one action for one user on one of their projects, and charge for it. `admin` must be a service-role client. */
export async function executeAction(admin: SupabaseClient, userId: string, projectId: string, actionId: string): Promise<ExecOutcome> {
  const def = actionById(actionId)
  if (!def || def.opens) return { ok: false, status: 400, body: { error: 'Unknown action' } }

  const { data: project } = await admin.from('projects').select('name, files, published_url, is_public').eq('id', projectId).eq('user_id', userId).single()
  if (!project) return { ok: false, status: 404, body: { error: 'Project not found' } }

  const cost = def.credits
  const { data: profile } = await admin.from('profiles').select('credits').eq('id', userId).single()
  if ((profile?.credits ?? 0) < cost) return { ok: false, status: 402, body: { error: `Not enough credits. This costs ${cost}.`, gate: 'upgrade', cost } }

  let previousFiles: ProjectFiles | null = null
  if (actionId === 'release-notes') {
    // Saved versions live in two tables (see VersionHistory): snapshots, which the top bar and every build write, and
    // the older project_versions. The newest of the two is what the project is compared with.
    const latest = async (table: string) => {
      const { data } = await admin.from(table).select('files, created_at').eq('project_id', projectId).eq('user_id', userId).order('created_at', { ascending: false }).limit(1)
      return (data?.[0] ?? null) as { files: ProjectFiles | null; created_at: string } | null
    }
    const [snap, ver] = await Promise.all([latest('project_snapshots'), latest('project_versions')])
    const newest = [snap, ver].filter((x): x is { files: ProjectFiles; created_at: string } => !!x?.files).sort((x, y) => y.created_at.localeCompare(x.created_at))[0]
    previousFiles = newest?.files ?? null
  }

  // The built page itself, from our own storage: never an address supplied by anyone.
  let publishedHtml: string | null = null
  let browse: Browse | undefined
  if (actionId === 'browser-run' && project.is_public) {
    const { data: built } = await admin.storage.from('published-apps').download(`${projectId}/index.html`)
    publishedHtml = built ? await built.text() : null
    browse = (await import('./headless')).headlessBrowse
  }

  let result: ActionResult
  try {
    result = await runAction(actionId, {
      name: String(project.name ?? ''),
      files: (project.files ?? {}) as ProjectFiles,
      publishedUrl: project.is_public ? (project.published_url ?? null) : null,
      previousFiles,
      publishedHtml,
    }, { generate, browse })
  } catch (e) {
    console.error('[dev-actions]', actionId, e)
    return { ok: false, status: 422, body: { error: plainError(e), cost: 0 } }
  }

  const { data: deducted, error: deductErr } = await admin.rpc('deduct_credits', { p_user_id: userId, p_amount: cost })
  if (deductErr || deducted === null || deducted?.new_credits === undefined) return { ok: false, status: 402, body: { error: 'Could not charge credits for this check.', gate: 'upgrade', cost } }
  admin.from('credit_usage').insert({ user_id: userId, amount: cost, reason: `dev-action:${actionId}`, credits_before: deducted.new_credits + cost, credits_after: deducted.new_credits }).then(() => {}, () => {})
  return { ok: true, status: 200, result, cost, creditsRemaining: deducted.new_credits }
}
