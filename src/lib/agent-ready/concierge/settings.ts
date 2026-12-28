// The owner's switch for the site assistant, and its daily limit. Kept beside the page in storage, so no database change is needed.
// OFF unless the owner turned it on AND the platform has it switched on (SITE_CONCIERGE=on): the assistant uses an AI model on every message,
// and who pays for that has not been decided, so nothing here can start by itself.
type Storage = { from: (bucket: string) => { upload: (path: string, body: string, opts: Record<string, unknown>) => Promise<{ error: unknown }>; download: (path: string) => Promise<{ data: Blob | null }> } }
type Admin = { storage: Storage }

export interface ConciergeSettings { enabled: boolean; /** Replies the assistant may give in a day on this site. */ dailyTurns: number; greeting: string }
// A low default and a low ceiling while this is a pilot: the cost of every reply is ours, so what a site can use in a day is kept small.
export const DEFAULT_SETTINGS: ConciergeSettings = { enabled: false, dailyTurns: 50, greeting: '' }
export const DAILY_TURNS = { min: 10, max: 200 } as const
export const conciergePath = (projectId: string) => `${projectId}/concierge.json`

/** Is the feature on for the platform? Needs the switch and a secret for the Send press. Fails closed. */
export function conciergeAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.SITE_CONCIERGE === 'on' && !!env.SITE_CONCIERGE_SECRET && env.SITE_CONCIERGE_SECRET.length >= 16
}

export function normalizeSettings(raw: unknown): ConciergeSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const n = Number(r.dailyTurns)
  return {
    enabled: r.enabled === true,
    dailyTurns: Number.isFinite(n) ? Math.min(DAILY_TURNS.max, Math.max(DAILY_TURNS.min, Math.round(n))) : DEFAULT_SETTINGS.dailyTurns,
    greeting: typeof r.greeting === 'string' ? r.greeting.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) : '',
  }
}

export async function readSettings(admin: Admin, projectId: string): Promise<ConciergeSettings> {
  try {
    const { data } = await admin.storage.from('published-apps').download(conciergePath(projectId))
    return data ? normalizeSettings(JSON.parse(await data.text())) : { ...DEFAULT_SETTINGS }
  } catch { return { ...DEFAULT_SETTINGS } }
}

export async function writeSettings(admin: Admin, projectId: string, s: ConciergeSettings): Promise<boolean> {
  try {
    const { error } = await admin.storage.from('published-apps').upload(conciergePath(projectId), JSON.stringify(normalizeSettings(s)) + '\n', { contentType: 'application/json', upsert: true })
    return !error
  } catch { return false }
}

// ---------- how much it has been used (approximate) ----------
// A small tally beside the settings, so the owner and the founder can see how many replies a site has used. It is read-then-write, so two
// replies at the same instant can count as one: good enough for a pilot, and not a bill. What a reply costs in money is recorded by the
// platform's own usage log under the label "site-concierge".
export interface Usage { month: string; replies: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; requestsSent: number; today: { day: string; replies: number } }
export const usagePath = (projectId: string) => `${projectId}/concierge-usage.json`
const EMPTY = (now: Date): Usage => ({ month: now.toISOString().slice(0, 7), replies: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, requestsSent: 0, today: { day: now.toISOString().slice(0, 10), replies: 0 } })
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0)

/** The tally for this month and today; a new month or a new day starts from zero. */
export async function readUsage(admin: Admin, projectId: string, now = new Date()): Promise<Usage> {
  const fresh = EMPTY(now)
  try {
    const { data } = await admin.storage.from('published-apps').download(usagePath(projectId))
    if (!data) return fresh
    const j = JSON.parse(await data.text()) as Partial<Usage> & { today?: Partial<Usage['today']> }
    const sameMonth = j.month === fresh.month
    const sameDay = j.today?.day === fresh.today.day
    return {
      month: fresh.month,
      replies: sameMonth ? num(j.replies) : 0, inputTokens: sameMonth ? num(j.inputTokens) : 0, outputTokens: sameMonth ? num(j.outputTokens) : 0,
      cacheReadTokens: sameMonth ? num(j.cacheReadTokens) : 0, requestsSent: sameMonth ? num(j.requestsSent) : 0,
      today: { day: fresh.today.day, replies: sameDay ? num(j.today?.replies) : 0 },
    }
  } catch { return fresh }
}

export async function recordUsage(admin: Admin, projectId: string, add: { replies?: number; inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; requestsSent?: number }, now = new Date()): Promise<void> {
  try {
    const u = await readUsage(admin, projectId, now)
    u.replies += num(add.replies); u.today.replies += num(add.replies)
    u.inputTokens += num(add.inputTokens); u.outputTokens += num(add.outputTokens); u.cacheReadTokens += num(add.cacheReadTokens)
    u.requestsSent += num(add.requestsSent)
    await admin.storage.from('published-apps').upload(usagePath(projectId), JSON.stringify(u) + '\n', { contentType: 'application/json', upsert: true })
  } catch { /* a counter must never break a conversation */ }
}
