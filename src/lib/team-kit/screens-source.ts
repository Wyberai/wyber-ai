// The screens written into a project by "Add team, CRM and client portal". The database rules (schema.ts) decide what anyone may see; these only show it.
// Sign-in, page frame and styles are the same as the booking screens, copied into the project's own src/wyber-team folder.

export const GATE_TSX = String.raw`import { useEffect, useState, type ReactNode } from 'react'
import TeamPage from './TeamPage'
import PortalPage from './PortalPage'

/** #/team is for staff, #/portal is for clients; every other address shows the app as before. */
export default function TeamGate({ children }: { children: ReactNode }) {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const on = () => setHash(window.location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  if (hash.startsWith('#/team')) return <TeamPage />
  if (hash.startsWith('#/portal')) return <PortalPage />
  return <>{children}</>
}
`

export const TEAM_TSX = String.raw`import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { db } from './client'
import { Page, SignIn, useSession, when } from './shared'

type Client = { id: string; name: string; email: string; phone: string }
type Deal = { id: string; client_id: string; title: string; stage: string; value_minor: number; follow_up: string | null }
type Note = { id: string; body: string; shared_with_client: boolean; created_at: string }
type Ask = { id: string; client_id: string; body: string; status: string; created_at: string }
const STAGES: [string, string][] = [['lead', 'New lead'], ['talking', 'Talking'], ['quoted', 'Quoted'], ['won', 'Won'], ['lost', 'Lost']]

export default function TeamPage() {
  const session = useSession()
  const [role, setRole] = useState<string | null | undefined>(undefined)
  const [clients, setClients] = useState<Client[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [asks, setAsks] = useState<Ask[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [notes, setNotes] = useState<Note[]>([])
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState('')

  const fail = (e: { message: string } | null) => { setProblem(e ? e.message : ''); return !!e }
  const load = useCallback(async () => {
    const [c, d, a] = await Promise.all([
      db.from('clients').select('id,name,email,phone').order('name'),
      db.from('deals').select('id,client_id,title,stage,value_minor,follow_up').order('created_at', { ascending: false }),
      db.from('client_requests').select('id,client_id,body,status,created_at').eq('status', 'open').order('created_at'),
    ])
    if (fail(c.error || d.error || a.error)) return
    setClients(c.data ?? []); setDeals(d.data ?? []); setAsks(a.data ?? [])
  }, [])
  const loadNotes = useCallback(async (id: string) => {
    const { data, error } = await db.from('client_notes').select('id,body,shared_with_client,created_at').eq('client_id', id).order('created_at', { ascending: false })
    if (!fail(error)) setNotes(data ?? [])
  }, [])

  useEffect(() => {
    if (!session) return
    db.rpc('my_team_role').then(({ data, error }) => { if (!fail(error)) setRole((data as string | null) ?? null) })
  }, [session])
  useEffect(() => { if (role) void load() }, [role, load])
  useEffect(() => { setNotes([]); if (open) void loadNotes(open) }, [open, loadNotes])

  const addClient = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget); const form = e.currentTarget
    const { error } = await db.from('clients').insert({ name: String(f.get('name')).trim(), email: String(f.get('email')).trim().toLowerCase(), phone: String(f.get('phone')).trim() })
    if (!fail(error)) { form.reset(); void load() }
  }
  const addDeal = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget); const form = e.currentTarget
    const { error } = await db.from('deals').insert({ client_id: open, title: String(f.get('title')).trim(), value_minor: Math.round(Number(f.get('value') || 0) * 100), follow_up: String(f.get('follow_up')) || null })
    if (!fail(error)) { form.reset(); void load() }
  }
  const addNote = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget); const form = e.currentTarget
    const { error } = await db.from('client_notes').insert({ client_id: open, body: String(f.get('body')).trim(), shared_with_client: f.get('share') === 'on' })
    if (!fail(error) && open) { form.reset(); void loadNotes(open) }
  }
  const addStaff = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const email = String(new FormData(e.currentTarget).get('email')).trim()
    setDone('')
    const { data, error } = await db.rpc('add_staff', { member_email: email })
    if (!fail(error)) setDone(data ? email + ' can now use this page.' : 'No confirmed account with that email yet. Ask them to create one here first.')
  }

  if (!session) return <Page title="Team" session={session}>{session === null ? <p>Loading…</p> : <SignIn why="For the people who work here." />}</Page>
  if (role === undefined) return <Page title="Team" session={session}><p>Loading…</p>{problem ? <p role="alert" className="wb-bad">{problem}</p> : null}</Page>
  if (role === null) return <Page title="Team" session={session}><p>This account is not on the team. Ask the owner to add {session.user.email}.</p></Page>

  const client = clients.find(c => c.id === open)
  const name = (id: string) => clients.find(c => c.id === id)?.name ?? 'A client'
  return (
    <Page title={client ? client.name : 'Team'} session={session}>
      {problem ? <p role="alert" className="wb-bad">{problem}</p> : null}
      {client ? (
        <>
          <button type="button" className="wb-link" onClick={() => setOpen(null)}>All clients</button>
          <p className="wb-quiet">{[client.email, client.phone].filter(Boolean).join(' · ')}</p>
          <section className="wb-card">
            <h2>Deals</h2>
            {deals.filter(d => d.client_id === client.id).map(d => (
              <label key={d.id}>{d.title} · {(d.value_minor / 100).toLocaleString('en-IN')}{d.follow_up ? ' · follow up ' + d.follow_up : ''}
                <select value={d.stage} onChange={async e => { const { error } = await db.from('deals').update({ stage: e.target.value }).eq('id', d.id); if (!fail(error)) void load() }}>
                  {STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            ))}
            <form onSubmit={addDeal}>
              <label>New deal<input name="title" required maxLength={160} /></label>
              <label>Value<input name="value" type="number" min="0" step="0.01" /></label>
              <label>Follow up on<input name="follow_up" type="date" /></label>
              <button type="submit" className="wb-primary">Add deal</button>
            </form>
          </section>
          <section className="wb-card">
            <h2>Notes</h2>
            {notes.map(n => <p key={n.id}>{n.body}<br /><span className="wb-quiet">{when(n.created_at)} · {n.shared_with_client ? 'the client can see this' : 'team only'}</span></p>)}
            <form onSubmit={addNote}>
              <label>New note<textarea name="body" required maxLength={4000} rows={3} /></label>
              <label><input name="share" type="checkbox" /> Let the client see this note</label>
              <button type="submit" className="wb-primary">Save note</button>
            </form>
          </section>
        </>
      ) : (
        <>
          {asks.length ? (
            <section className="wb-card">
              <h2>Waiting for you</h2>
              {asks.map(a => (
                <p key={a.id}><strong>{name(a.client_id)}:</strong> {a.body}<br />
                  <button type="button" className="wb-link" onClick={async () => { const { error } = await db.from('client_requests').update({ status: 'done' }).eq('id', a.id); if (!fail(error)) void load() }}>Mark done</button>
                </p>
              ))}
            </section>
          ) : null}
          <section className="wb-card">
            <h2>Clients</h2>
            {clients.length ? clients.map(c => <p key={c.id}><button type="button" className="wb-link" onClick={() => setOpen(c.id)}>{c.name}</button> <span className="wb-quiet">{deals.filter(d => d.client_id === c.id && d.stage !== 'won' && d.stage !== 'lost').length} open</span></p>) : <p className="wb-quiet">No clients yet.</p>}
            <form onSubmit={addClient}>
              <label>Name<input name="name" required maxLength={120} /></label>
              <label>Email (needed for their portal)<input name="email" type="email" /></label>
              <label>Phone<input name="phone" maxLength={30} /></label>
              <button type="submit" className="wb-primary">Add client</button>
            </form>
          </section>
          {role === 'owner' ? (
            <form className="wb-card" onSubmit={addStaff}>
              <h2>Add a staff member</h2>
              <label>Their email<input name="email" type="email" required /></label>
              {done ? <p role="status" className="wb-good">{done}</p> : null}
              <button type="submit" className="wb-primary">Add</button>
            </form>
          ) : null}
        </>
      )}
    </Page>
  )
}
`

export const PORTAL_TSX = String.raw`import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { db } from './client'
import { BUSINESS_NAME } from './config'
import { Page, SignIn, useSession, when } from './shared'

type Note = { id: string; body: string; created_at: string }
type Ask = { id: string; body: string; status: string; created_at: string }

export default function PortalPage() {
  const session = useSession()
  const [clientId, setClientId] = useState<string | null | undefined>(undefined)
  const [notes, setNotes] = useState<Note[]>([])
  const [asks, setAsks] = useState<Ask[]>([])
  const [problem, setProblem] = useState('')
  const fail = (e: { message: string } | null) => { setProblem(e ? e.message : ''); return !!e }

  const load = useCallback(async (id: string) => {
    const [n, a] = await Promise.all([
      db.from('client_notes').select('id,body,created_at').eq('client_id', id).eq('shared_with_client', true).order('created_at', { ascending: false }),
      db.from('client_requests').select('id,body,status,created_at').eq('client_id', id).order('created_at', { ascending: false }),
    ])
    if (fail(n.error || a.error)) return
    setNotes(n.data ?? []); setAsks(a.data ?? [])
  }, [])

  useEffect(() => {
    if (!session) return
    db.rpc('claim_client').then(({ data, error }) => { if (!fail(error)) setClientId((data as string | null) ?? null) })
  }, [session])
  useEffect(() => { if (clientId) void load(clientId) }, [clientId, load])

  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const body = String(new FormData(e.currentTarget).get('body')).trim(); const form = e.currentTarget
    const { error } = await db.from('client_requests').insert({ client_id: clientId, body })
    if (!fail(error) && clientId) { form.reset(); void load(clientId) }
  }

  const title = 'Your page at ' + BUSINESS_NAME
  if (!session) return <Page title={title} session={session}>{session === null ? <p>Loading…</p> : <SignIn why="Use the email address you gave us." />}</Page>
  if (clientId === undefined) return <Page title={title} session={session}><p>Loading…</p>{problem ? <p role="alert" className="wb-bad">{problem}</p> : null}</Page>
  if (clientId === null) return <Page title={title} session={session}><p>We have no page for {session.user.email} yet. Ask us to add that address.</p></Page>

  return (
    <Page title={title} session={session}>
      {problem ? <p role="alert" className="wb-bad">{problem}</p> : null}
      <section className="wb-card">
        <h2>From us</h2>
        {notes.length ? notes.map(n => <p key={n.id}>{n.body}<br /><span className="wb-quiet">{when(n.created_at)}</span></p>) : <p className="wb-quiet">Nothing shared yet.</p>}
      </section>
      <section className="wb-card">
        <h2>Your requests</h2>
        {asks.map(a => <p key={a.id}>{a.body}<br /><span className="wb-quiet">{when(a.created_at)} · {a.status === 'done' ? 'done' : 'we have it'}</span></p>)}
        <form onSubmit={send}>
          <label>Send us a message<textarea name="body" required maxLength={4000} rows={3} /></label>
          <button type="submit" className="wb-primary">Send</button>
        </form>
      </section>
    </Page>
  )
}
`
