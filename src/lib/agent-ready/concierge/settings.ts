// The owner's switch for the site assistant, and its daily limit. Kept beside the page in storage, so no database change is needed.
// OFF unless the owner turned it on AND the platform has it switched on (SITE_CONCIERGE=on): the assistant uses an AI model on every message,
// and who pays for that has not been decided, so nothing here can start by itself.
type Storage = { from: (bucket: string) => { upload: (path: string, body: string, opts: Record<string, unknown>) => Promise<{ error: unknown }>; download: (path: string) => Promise<{ data: Blob | null }> } }
type Admin = { storage: Storage }

export interface ConciergeSettings { enabled: boolean; /** Replies the assistant may give in a day on this site. */ dailyTurns: number; greeting: string }
export const DEFAULT_SETTINGS: ConciergeSettings = { enabled: false, dailyTurns: 150, greeting: '' }
export const DAILY_TURNS = { min: 10, max: 500 } as const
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
