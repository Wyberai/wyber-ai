'use client'
import Link from 'next/link'
import { useState } from 'react'
import { DeskShell, send, showTime, useNow } from '@/components/desk/DeskShell'
import type { DeskUser } from '@/lib/desk/rules'
import type { Run, Source } from '@/lib/desk/research'

const NAMES: Record<Source, string> = { apollo: 'Apollo', apify: 'Apify', finder: 'Continuum finder' }

export default function ResearchClient({ user, team, runs, ready, loadError }: { user: DeskUser; team: { email: string; name: string }[]; runs: Run[]; ready: Record<Source, boolean>; loadError: string | null }) {
  const now = useNow()
  const [source, setSource] = useState<Source>(ready.apollo ? 'apollo' : ready.apify ? 'apify' : 'finder')
  const [f, setF] = useState({ titles: 'Founder, Owner, Managing Director, Operations Manager', countries: 'United Arab Emirates', keywords: '', limit: '25', actor: '', dataset: '' })
  const [owners, setOwners] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function post(what: string, body: unknown) {
    setBusy(what); setError('')
    const r = await send<object>('POST', '/api/desk/research', body)
    if (r.error) { setError(r.error); setBusy(''); return }
    window.location.reload()
  }
  const field = (k: keyof typeof f, label: string, hint?: string) => <label className="desk-field">{label}<input className="desk-input" value={f[k]} placeholder={hint} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>

  return (
    <DeskShell user={user} active="research" eyebrow="Team lead" title="Lead research"
      actions={<Link className="desk-btn" href="/desk/upload">Upload an Excel list instead</Link>}>
      {loadError && <div className="desk-error" role="alert">Could not load: {loadError}. Apply the migration <code>20261229000001_sales_outbound.sql</code>.</div>}
      <form className="desk-card desk-col" onSubmit={e => { e.preventDefault(); post('search', { source, ...f, owners }) }}>
        <h2>Find leads</h2>
        <div className="desk-row">{(Object.keys(NAMES) as Source[]).map(s => <button key={s} type="button" className="desk-btn" aria-pressed={source === s} onClick={() => setSource(s)}>{NAMES[s]}{ready[s] ? '' : ' (no key)'}</button>)}</div>
        <div className="desk-two">
          {source !== 'apify' && field('titles', 'Job titles')}
          {field('countries', 'Countries or cities')}
          {field('keywords', source === 'apify' ? 'What to search for' : 'Industry or keyword', source === 'apify' ? 'trading companies' : 'logistics')}
          {field('limit', 'How many (up to 100)')}
          {source === 'apify' && field('actor', 'Actor to run', 'username/actor-name')}
          {source === 'apify' && field('dataset', 'Or a finished dataset ID')}
        </div>
        {team.length > 0 && <div className="desk-row"><span className="desk-muted">Share between:</span>{team.map(m => <label key={m.email} className="desk-check"><input type="checkbox" checked={owners.includes(m.email)} onChange={e => setOwners(o => (e.target.checked ? [...o, m.email] : o.filter(x => x !== m.email)))} />{m.name}</label>)}</div>}
        <p className="desk-muted">{source === 'apollo' ? 'Apollo charges credits for each email it reveals.' : source === 'apify' ? 'Apify charges your account for each run.' : 'The finder uses your Continuum quota.'} Only new, reachable people are added. Nobody is contacted.</p>
        {error && <div className="desk-error" role="alert">{error}</div>}
        <div className="desk-row"><button type="submit" className="desk-btn" data-main="true" disabled={!!busy || !ready[source]}>{busy === 'search' ? 'Searching…' : 'Find leads'}</button></div>
      </form>
      <section className="desk-card desk-col">
        <div className="desk-row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Searches</h2>
          {runs.some(r => r.status === 'running') && <button type="button" className="desk-btn" disabled={!!busy} onClick={() => post('collect', { collect: true })}>{busy === 'collect' ? 'Collecting…' : 'Collect finished'}</button>}
        </div>
        {runs.length === 0 ? <p className="desk-muted">No searches yet.</p> : (
          <div className="desk-scroll"><table className="desk-table">
            <thead><tr><th>When</th><th>Source</th><th>Looked for</th><th>State</th><th>Found</th><th>Added</th><th>Notes</th></tr></thead>
            <tbody>{runs.map(r => (
              <tr key={r.id}>
                <td>{showTime(r.created_at, now)}</td><td>{NAMES[r.source as Source] ?? r.source}</td>
                <td>{[r.query.keywords, r.query.titles?.join(', '), r.query.countries?.join(', ')].filter(Boolean).join(' · ')}</td>
                <td><span className="desk-chip" data-tone={r.status === 'done' ? 'ok' : r.status === 'failed' ? 'bad' : 'info'}>{r.status}</span></td>
                <td>{r.found}</td><td>{r.added}</td><td className="desk-sub">{r.note}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </DeskShell>
  )
}
