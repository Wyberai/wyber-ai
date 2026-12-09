import { createClient, createAdminClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin'
import { dropoff, draftNote, STAGES, type Records, type StageId } from '@/lib/ops/dropoff'
import { unsubscribeUrl } from '@/lib/email/unsubscribe'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import CompanyNav from '@/components/admin/CompanyNav'

export const metadata: Metadata = { title: 'Drop-off — admin', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

const RANGES = [7, 30, 90, 3650]
const SHOWN = 40

/** The database hands out 1,000 rows at a time. */
async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < 200_000; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < 1000) break
  }
  return out
}

export default async function DropoffPage({ searchParams }: { searchParams: Promise<{ days?: string; stage?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/admin/dropoff')
  if (!isAdminEmail(user.email)) redirect('/dashboard')

  const q = await searchParams
  const days = RANGES.includes(Number(q.days)) ? Number(q.days) : 30
  const stage = (STAGES.find(s => s.id === q.stage)?.id ?? 'project') as StageId
  const db = createAdminClient()
  const since = new Date(Date.now() - days * 86_400_000).toISOString()

  let report, problem = ''
  try {
    const records: Records = {
      profiles: await every((a, b) => db.from('profiles').select('id, email, plan, credits, created_at, country, email_opt_out').gte('created_at', since).order('created_at').range(a, b)),
      projects: await every((a, b) => db.from('projects').select('user_id, published_url').order('id').range(a, b)),
      builds: await every((a, b) => db.from('generations').select('user_id, files_changed').gte('created_at', since).order('id').range(a, b)),
      checkouts: await every((a, b) => db.from('checkout_attempts').select('user_id, converted').order('id').range(a, b)),
    }
    report = dropoff(records)
  } catch (e) {
    problem = e instanceof Error ? e.message : String(e)
  }

  const box = { border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, padding: 14 } as const
  const link = (on: boolean) => ({ padding: '6px 12px', borderRadius: 8, fontSize: 13, fontWeight: 600, textDecoration: 'none', color: on ? '#fff' : '#8b94a7', background: on ? '#0EA5E9' : 'transparent' }) as const
  const stopped = report?.people.filter(p => p.stage === stage) ?? []

  return (
    <>
      <CompanyNav />
      <main style={{ background: '#07080d', color: '#e8ecf4', minHeight: '100vh', padding: 'clamp(16px,3vw,40px)', fontFamily: 'system-ui, sans-serif' }}>
        <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>Where people stop</h1>
        <p style={{ color: '#8b94a7', fontSize: 13, margin: '0 0 12px' }}>People who joined in the chosen period. Our own accounts are not counted. Nothing is sent from this page.</p>
        <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
          {RANGES.map(d => <Link key={d} href={`/admin/dropoff?days=${d}&stage=${stage}`} style={link(d === days)}>{d === 3650 ? 'All time' : `${d} days`}</Link>)}
        </div>
        {problem && <p role="alert" style={{ color: '#f87171' }}>Could not read the records: {problem}</p>}
        {report && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
              {report.reached.map(r => (
                <Link key={r.id} href={`/admin/dropoff?days=${days}&stage=${r.id}`} style={{ ...box, textDecoration: 'none', color: 'inherit', borderColor: r.id === stage ? '#0EA5E9' : 'rgba(255,255,255,0.12)' }}>
                  <div style={{ fontSize: 12, color: '#8b94a7' }}>{r.label}</div>
                  <div style={{ fontSize: 26, fontWeight: 800 }}>{r.count}</div>
                  <div style={{ fontSize: 12, color: '#8b94a7' }}>{r.percent}% of signups</div>
                </Link>
              ))}
            </div>
            <h2 style={{ fontSize: 16, margin: '24px 0 8px' }}>{STAGES.find(s => s.id === stage)!.stopped}: {stopped.length}{stopped.length > SHOWN ? `, newest ${SHOWN} shown` : ''}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {stopped.slice(0, SHOWN).map(p => {
                const note = draftNote(p, unsubscribeUrl(p.email))
                return (
                  <div key={p.email} style={{ ...box, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13 }}>{p.email}<span style={{ color: '#8b94a7' }}> · joined {p.joined.slice(0, 10)}{p.country ? ` · ${p.country}` : ''} · {p.credits} credits left</span></span>
                    {p.optedOut
                      ? <span style={{ fontSize: 12, color: '#8b94a7' }}>Asked not to be emailed</span>
                      : <a href={`mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(note.subject)}&body=${encodeURIComponent(note.body)}`} style={link(true)}>Write to them</a>}
                  </div>
                )
              })}
              {!stopped.length && <p style={{ color: '#8b94a7', fontSize: 13 }}>Nobody stopped here in this period.</p>}
            </div>
          </>
        )}
      </main>
    </>
  )
}
