// The whole of what a published app may ask: "a visitor filled in a form". Which app, who owns it and where the entry
// goes are all read on the server. Nothing is ever read back to the caller.
import { cleanEntry, type Entry } from './entry'
import { destination, type Choices, type DestinationId, type Job } from './destinations'

export interface FormsStore {
  project(id: string): Promise<{ id: string; user_id: string; name: string | null; is_public: boolean | null; published_url: string | null } | null>
  /** The owner's own saved choices; a row saved by anyone else is not returned. */
  choices(projectId: string, ownerId: string): Promise<Choices>
  ownerEmail(ownerId: string): Promise<string>
}
export interface Ctx {
  store: FormsStore
  ip: string
  allow: (key: string, max: number, windowMs: number) => Promise<boolean>
  run: (ownerId: string, job: Job) => Promise<void>
  /** A destination stopped accepting: tell the owner, so it can be reconnected. */
  broken: (ownerId: string, projectId: string, id: DestinationId, why: string) => Promise<void>
  /** An entry that is going somewhere real arrived: tell the owner (never what it says). */
  received?: (ownerId: string, projectId: string, projectName: string | null) => Promise<void>
  /** How long one destination may take before it is given up on and treated as broken. Default 20 seconds. */
  timeoutMs?: number
}
export interface Reply { status: number; body: { ok: boolean; error?: string } }

/** What one visitor and one app may send. Published to agents in the action list, so keep it here and nowhere else. */
export const FORM_LIMITS = { perMinutePerVisitor: 5, perDayPerApp: 200 } as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ok: Reply = { status: 200, body: { ok: true } }
const fail = (status: number, error: string): Reply => ({ status, body: { ok: false, error } })

export async function handleFormEntry(input: unknown, ctx: Ctx): Promise<Reply> {
  const body = (input && typeof input === 'object' ? input : {}) as { projectId?: unknown; fields?: unknown; trap?: unknown }
  const projectId = String(body.projectId ?? '')
  if (!UUID.test(projectId)) return fail(400, 'Missing project.')
  if (!(await ctx.allow(`forms:ip:${projectId}:${ctx.ip}`, FORM_LIMITS.perMinutePerVisitor, 60_000))) return fail(429, 'Too many entries. Try again shortly.')
  const project = await ctx.store.project(projectId)
  if (!project || !project.is_public || !project.published_url) return fail(404, 'Not available.')
  // A filled trap field is a robot; it is told all is well and nothing is sent.
  if (String(body.trap ?? '').trim()) return ok
  const entry = cleanEntry(body.fields)
  if (!entry) return ok
  const out = await deliverEntry(ctx, project, projectId, entry)
  // A person is told "sent" even when nowhere is connected (the form sender is not on the page then anyway); only the day limit is said out loud.
  return out.state === 'day-limit' ? fail(429, 'This app has reached today’s limit.') : ok
}

type Project = NonNullable<Awaited<ReturnType<FormsStore['project']>>>
/** What became of an entry. "done" says how many of the places the owner chose took it. */
export type Delivery =
  | { state: 'not-connected' }
  | { state: 'day-limit' }
  | { state: 'done'; wanted: number; sent: number; failed: number }

/**
 * The one way an entry reaches the owner, whoever typed it: a visitor's form or an assistant acting for one.
 * Checks the owner's choices and the day limit, tells the owner, and runs each chosen place with its own time limit.
 */
export async function deliverEntry(ctx: Ctx, project: Project, projectId: string, entry: Entry): Promise<Delivery> {
  const choices = await ctx.store.choices(projectId, project.user_id)
  const wanted = Object.entries(choices).filter(([, c]) => c?.on) as [DestinationId, NonNullable<Choices[DestinationId]>][]
  if (!wanted.length) return { state: 'not-connected' }
  if (!(await ctx.allow(`forms:day:${projectId}`, FORM_LIMITS.perDayPerApp, 24 * 60 * 60_000))) return { state: 'day-limit' }

  await ctx.received?.(project.user_id, projectId, project.name).catch(() => {})
  const owner = { email: await ctx.store.ownerEmail(project.user_id), app: project.name || 'your app' }
  let sent = 0
  let failed = 0
  await Promise.all(wanted.map(async ([id, choice]) => {
    const job = destination(id)?.job(entry, choice, owner)
    if (!job) return
    try {
      let timer: ReturnType<typeof setTimeout> | undefined
      const gaveUp = new Promise<never>((_r, rej) => { timer = setTimeout(() => rej(new Error('It took too long to answer.')), ctx.timeoutMs ?? 20_000) })
      try { await Promise.race([ctx.run(project.user_id, job), gaveUp]) } finally { clearTimeout(timer) }
      sent++
    } catch (e) {
      failed++
      await ctx.broken(project.user_id, projectId, id, e instanceof Error ? e.message : String(e)).catch(() => {})
    }
  }))
  return { state: 'done', wanted: wanted.length, sent, failed }
}
