// The screen for the person who owns the product (not for its customers). In the demo it shows made-up customers, marked as
// such. Once real sign-in is added and the owner script has been run, it shows the real ones from the owner's database.
export const OWNER_CONSOLE_TSX = String.raw`import { useCallback, useEffect, useState } from 'react'
import { Badge, Button, Card, StatBlock } from '../wyber-ui'
import { CURRENCY, PLANS, planById } from '../plans'
import { PageHeader } from './parts'

type Customer = { id: string; email: string; joined: string; plan: string; status: 'active' | 'paused'; paidUntil: string | null }
type Db = { url: string; key: string; token: () => Promise<string | null> }

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
const sample = (): Customer[] => ['Demo customer A', 'Demo customer B', 'Demo customer C', 'Demo customer D', 'Demo customer E'].map((name, i) => ({
  id: 'demo-' + i, email: name, joined: day(-40 + i * 7), plan: PLANS[i % PLANS.length].id, status: i === 4 ? 'paused' : 'active', paidUntil: i % PLANS.length === 0 ? null : day(i === 3 ? -2 : 20),
}))

// Paying means paid up to today, whatever the price: a product whose prices are not set yet still has paying customers.
const isPaying = (c: Customer) => c.status === 'active' && Boolean(c.paidUntil) && c.paidUntil! >= day(0)
const monthly = (c: Customer) => {
  const p = planById(c.plan)
  if (p.price === null) return 0
  return p.period === 'year' ? p.price / 12 : p.price
}

export default function AdminPage() {
  const db = (window as unknown as { __WYBER_DB__?: Db }).__WYBER_DB__
  const [rows, setRows] = useState<Customer[]>(() => (db ? [] : sample()))
  const [problem, setProblem] = useState('')
  const [loading, setLoading] = useState(Boolean(db))

  const rpc = useCallback(async (name: string, body: unknown) => {
    const token = db ? await db.token() : null
    if (!db || !token) return null
    return fetch(db.url + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: db.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  }, [db])

  const read = useCallback(async () => {
    if (!db) return
    try {
      const res = await rpc('owner_customers', {})
      if (!res || !res.ok) {
        setProblem(res && res.status === 404 ? 'Run backend/owner.sql.txt in your Supabase SQL editor, then add your email to platform_owners.' : 'This account is not listed as the owner. Add your email to platform_owners in your database.')
        setRows([])
      } else {
        const data = await res.json()
        setProblem('')
        setRows((data as any[]).map(r => ({ id: r.user_id, email: r.email, joined: String(r.joined).slice(0, 10), plan: r.plan, status: r.status, paidUntil: r.paid_until })))
      }
    } catch { setProblem('Your database could not be reached.') }
    setLoading(false)
  }, [db, rpc])
  useEffect(() => { read() }, [read])

  const change = async (c: Customer, patch: Partial<Customer>) => {
    const next = { ...c, ...patch }
    if (!db) { setRows(all => all.map(r => (r.id === c.id ? next : r))); return }
    const res = await rpc('owner_set_customer', { target: c.id, new_plan: next.plan, new_status: next.status, new_paid_until: next.paidUntil })
    if (!res || !res.ok) { setProblem('That change was not saved.'); return }
    read()
  }

  const paying = rows.filter(isPaying)
  const priced = paying.every(c => planById(c.plan).price !== null)
  const income = paying.reduce((n, c) => n + monthly(c), 0)
  const demo = !db
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Owner console" intro="For you, the owner of this product. Your customers do not see their own or anyone else's details here." />
      {demo ? <p className="rounded-xl border border-border bg-muted p-4 text-sm text-muted-foreground" role="status">These are made-up customers, to show how it works. To see real ones: connect your database, add sign-in, then run backend/owner.sql.txt and add your email as the owner.</p> : null}
      {problem ? <p className="rounded-xl border border-border bg-muted p-4 text-sm text-foreground" role="alert">{problem}</p> : null}
      <section aria-label="Totals" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-5"><StatBlock value={rows.length} label={demo ? 'Customers (demo)' : 'Customers'} /></Card>
        <Card className="p-5"><StatBlock value={paying.length} label="Paying" /></Card>
        <Card className="p-5"><StatBlock value={priced ? CURRENCY + Math.round(income).toLocaleString('en-IN') : 'Set prices'} label="Each month" /></Card>
        <Card className="p-5"><StatBlock value={rows.filter(c => c.status === 'paused').length} label="Paused" /></Card>
      </section>
      {loading ? <p className="text-sm text-muted-foreground" role="status">Loading your customers…</p> : null}
      {!loading && !problem && rows.length === 0 ? <p className="text-sm text-muted-foreground">Nobody has signed up yet.</p> : null}
      <ul className="space-y-3">
        {rows.map(c => (
          <li key={c.id}>
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{c.email}</p>
                <p className="text-xs text-muted-foreground">{'Joined ' + c.joined + (c.paidUntil ? ' · paid until ' + c.paidUntil : '')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{c.status === 'paused' ? 'Paused' : c.paidUntil && c.paidUntil < day(0) ? 'Payment due' : 'Active'}</Badge>
                <select aria-label={'Plan for ' + c.email} value={c.plan} onChange={e => change(c, { plan: e.target.value })} className="min-h-[36px] rounded-md border border-border bg-background px-2 text-sm text-foreground">
                  {PLANS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <Button size="sm" variant="outline" onClick={() => change(c, { paidUntil: day(30) })}>Mark paid</Button>
                <Button size="sm" variant="outline" onClick={() => change(c, { status: c.status === 'paused' ? 'active' : 'paused' })}>{c.status === 'paused' ? 'Resume' : 'Pause'}</Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  )
}
`
