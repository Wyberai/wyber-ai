// The "Problems" list for a published app: visitor script errors, the app not answering, and the app coming back.
// Pure helpers over the alert rows the editor already receives (notifications of type app_error).

export interface ProblemRow {
  id: string
  created_at: string
  read?: boolean
  payload: { message?: string; stack?: string; path?: string; count?: number; firstSeen?: string; lastSeen?: string; fingerprint?: string; liveUrl?: string; resolvedAt?: string }
}

export type ProblemKind = 'down' | 'recovered' | 'script'

export interface Problem {
  id: string
  kind: ProblemKind
  message: string
  count: number
  firstSeen: string
  lastSeen: string
  path: string
  stack: string
  liveUrl: string
  unread: boolean
  /** A downtime alert whose app has answered since. */
  resolved: boolean
}

export const DOWN = 'app-down'
export const BACK = 'app-back'
export const DAYS = 7

export const kindOf = (fingerprint?: string): ProblemKind => (fingerprint === DOWN ? 'down' : fingerprint === BACK ? 'recovered' : 'script')

/** Alerts from the last `days` days, newest activity first, as plain objects the list can show. */
export function toProblems(rows: ProblemRow[], now = Date.now(), days = DAYS): Problem[] {
  const cutoff = now - days * 86_400_000
  return rows
    .map((r): Problem => {
      const p = r.payload ?? {}
      const kind = kindOf(p.fingerprint)
      return {
        id: r.id,
        kind,
        message: String(p.message ?? '').slice(0, 300),
        count: Math.max(1, Number(p.count ?? 1) || 1),
        firstSeen: p.firstSeen ?? r.created_at,
        lastSeen: p.lastSeen ?? r.created_at,
        path: String(p.path ?? ''),
        stack: String(p.stack ?? '').slice(0, 1200),
        liveUrl: typeof p.liveUrl === 'string' && /^https:\/\//.test(p.liveUrl) ? p.liveUrl : '',
        unread: r.read === false || r.read === undefined,
        resolved: kind === 'down' && Boolean(p.resolvedAt),
      }
    })
    .filter(p => new Date(p.lastSeen).getTime() >= cutoff)
    .sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime())
}

/** What still needs the owner: unread script errors and downtime that has not recovered. */
export function openCount(problems: Problem[]): number {
  return problems.filter(p => p.kind !== 'recovered' && !p.resolved && p.unread).length
}

export function headline(p: Problem): string {
  if (p.kind === 'down') return p.resolved ? 'Your app was not answering, and is back' : 'Your app is not answering'
  if (p.kind === 'recovered') return 'Your app is answering again'
  return p.count > 1 ? `Visitors hit an error ${p.count} times` : 'Visitors hit an error'
}

export function ago(iso: string, now = Date.now()): string {
  const m = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60000))
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`
}
