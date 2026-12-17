// Where people stop, and who they are: signed up, started a project, got something built, published, tried to pay, paid.
// Read only. Our own accounts are never counted.

export const STAGES = [
  { id: 'signed-up', label: 'Signed up', stopped: 'Signed up and went no further' },
  { id: 'project', label: 'Started a project', stopped: 'Started a project, nothing was built' },
  { id: 'built', label: 'Got something built', stopped: 'Built something, never published' },
  { id: 'published', label: 'Published', stopped: 'Published, never tried to pay' },
  { id: 'checkout', label: 'Tried to pay', stopped: 'Started paying and did not finish' },
  { id: 'paid', label: 'Paid', stopped: 'Paying' },
] as const
export type StageId = (typeof STAGES)[number]['id']

export interface Profile { id: string; email: string | null; plan: string | null; credits: number | null; created_at: string; country: string | null; email_opt_out?: boolean | null }
export interface Records {
  profiles: Profile[]
  projects: { user_id: string; published_url: string | null }[]
  builds: { user_id: string; files_changed: string[] | null }[]
  checkouts: { user_id: string; converted: boolean | null }[]
}
export interface Person { email: string; joined: string; country: string; credits: number; stage: StageId; optedOut: boolean }
export interface Report { total: number; reached: { id: StageId; label: string; count: number; percent: number }[]; people: Person[] }

const OWN = ['@wyberai.com', 'reconsignal', 'signalpulsehq.com', 'continuum', 'sumit.sutar259', 'vthaku89']
export const isOwnAccount = (email: string | null | undefined) => { const e = (email ?? '').toLowerCase(); return !e || OWN.some(o => e.includes(o)) }

export function dropoff(r: Records): Report {
  const projects = new Map<string, boolean>()
  for (const p of r.projects) projects.set(p.user_id, (projects.get(p.user_id) ?? false) || !!p.published_url)
  const built = new Set(r.builds.filter(b => b.files_changed?.length).map(b => b.user_id))
  const tried = new Set(r.checkouts.map(c => c.user_id))
  const converted = new Set(r.checkouts.filter(c => c.converted).map(c => c.user_id))

  const people = r.profiles.filter(p => !isOwnAccount(p.email)).map(p => {
    const published = projects.get(p.id) === true
    const stage: StageId = converted.has(p.id) || (!!p.plan && p.plan !== 'free') ? 'paid'
      : tried.has(p.id) ? 'checkout'
      : published ? 'published'
      : built.has(p.id) ? 'built'
      : projects.has(p.id) ? 'project'
      : 'signed-up'
    return { email: p.email!, joined: p.created_at, country: p.country ?? '', credits: p.credits ?? 0, stage, optedOut: !!p.email_opt_out }
  }).sort((a, b) => b.joined.localeCompare(a.joined))

  // "Reached" counts everyone at that step or beyond it.
  const rank = (id: StageId) => STAGES.findIndex(s => s.id === id)
  const reached = STAGES.map((s, i) => {
    const count = people.filter(p => rank(p.stage) >= i).length
    return { id: s.id, label: s.label, count, percent: people.length ? Math.round((count / people.length) * 100) : 0 }
  })
  return { total: people.length, reached, people }
}

const QUESTION: Record<StageId, string> = {
  'signed-up': 'You signed up for WyberAi and I would love to know what you were hoping to build.',
  project: 'You started a project on WyberAi. What were you trying to make, and what happened next?',
  built: 'You built something on WyberAi. What would it need before you showed it to someone?',
  published: 'You published a project on WyberAi. Is it doing the job you wanted it for?',
  checkout: 'You looked at our paid plans. Was there anything that held you back or did not work?',
  paid: 'You are paying for WyberAi, thank you. What is the one thing you wish it did better?',
}

/** A short note to send from your own mail. It asks one question and says how to stop hearing from us. */
export function draftNote(person: Person, unsubscribe: string): { subject: string; body: string } {
  return {
    subject: 'A quick question about WyberAi',
    body: `Hello,\n\n${QUESTION[person.stage]}\n\nOne line back is plenty, and I read every reply.\n\nWyberAi\n\nPrefer not to hear from us: ${unsubscribe}`,
  }
}
