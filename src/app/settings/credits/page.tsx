import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { summarise, type Bar, type UsageRow } from '@/lib/credit-summary'

export const metadata: Metadata = { title: 'Where your credits went' }
export const dynamic = 'force-dynamic'

const DAYS = 30
const MAX_ROWS = 2000

function Bars({ title, bars }: { title: string; bars: Bar[] }) {
  if (!bars.length) return null
  const top = Math.max(...bars.map(b => b.credits))
  return (
    <section style={{ marginBottom: 32 }}>
      <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 10 }}>{title}</h2>
      {bars.map(b => (
        <div key={b.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 180px) 1fr 56px', gap: 10, alignItems: 'center', marginBottom: 6, fontSize: 13 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.label}</span>
          <span aria-hidden style={{ height: 10, borderRadius: 5, width: `${Math.max(2, (b.credits / top) * 100)}%`, background: 'var(--app-accent)' }} />
          <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{b.credits}</span>
        </div>
      ))}
    </section>
  )
}

export default async function CreditHistoryPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/settings/credits')

  // Read as the signed-in person: the table only ever returns their own rows.
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString()
  const { data: rows, error } = await supabase.from('credit_usage')
    .select('amount, reason, credits_before, credits_after, created_at, project_id')
    .eq('user_id', user.id).gte('created_at', since).order('created_at', { ascending: false }).limit(MAX_ROWS)
  const ids = [...new Set((rows ?? []).map(r => r.project_id).filter(Boolean))] as string[]
  const { data: projects } = ids.length ? await supabase.from('projects').select('id, name').in('id', ids) : { data: [] }
  const s = summarise((rows ?? []) as UsageRow[], Object.fromEntries((projects ?? []).map(p => [p.id, p.name])))

  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '40px 20px', color: 'var(--app-text)', fontFamily: 'var(--font-sans)' }}>
      <Link href="/settings" style={{ fontSize: 13, color: 'var(--app-accent)' }}>&larr; Settings</Link>
      <h1 style={{ fontSize: 28, fontWeight: 800, margin: '14px 0 4px' }}>Where your credits went</h1>
      {error ? <p>Your usage could not be loaded just now. Please try again.</p> : (
        <>
          <p style={{ color: 'var(--app-text-2)', marginBottom: 28 }}>
            Last {DAYS} days: {s.spent} used{s.givenBack ? `, ${s.givenBack} given back` : ''}.{(rows ?? []).length === MAX_ROWS ? ` Only the latest ${MAX_ROWS} entries are counted.` : ''}
          </p>
          {s.spent === 0 && <p>Nothing used in this time.</p>}
          <Bars title="By what you did" bars={s.byKind} />
          <Bars title="By project" bars={s.byProject} />
          <Bars title="By day" bars={s.byDay} />
        </>
      )}
    </main>
  )
}
