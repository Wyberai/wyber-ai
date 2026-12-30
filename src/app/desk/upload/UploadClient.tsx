'use client'
import Link from 'next/link'
import { useState } from 'react'
import { DeskShell, send } from '@/components/desk/DeskShell'
import type { DeskUser } from '@/lib/desk/rules'

interface Summary { rows: number; added: number; alreadyThere: number; noContact: number; ownAddresses: number; unreadable: number; ignoredColumns: string[]; shares: { owner: string; count: number }[]; saved: boolean }

/** An Excel file is read in the browser: its first sheet, as CSV. */
async function asCsv(f: File): Promise<string> {
  if (!/\.xlsx?$/i.test(f.name)) return f.text()
  const XLSX = await import('xlsx')
  const book = XLSX.read(await f.arrayBuffer())
  return XLSX.utils.sheet_to_csv(book.Sheets[book.SheetNames[0]], { rawNumbers: false })
}

export default function UploadClient({ user, team, loadError }: { user: DeskUser; team: { email: string; name: string }[]; loadError: string | null }) {
  const [csv, setCsv] = useState('')
  const [source, setSource] = useState('')
  const [country, setCountry] = useState('')
  const [owners, setOwners] = useState<string[]>([])
  const [result, setResult] = useState<Summary | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const changed = () => { setResult(null); setError('') }

  async function run(dryRun: boolean) {
    setBusy(true); setError('')
    const r = await send<Summary>('POST', '/api/desk/import', { csv, source, country, owners, dryRun })
    setBusy(false)
    if (r.error) return setError(r.error)
    setResult(r)
  }
  const nameOf = (email: string) => team.find(m => m.email === email)?.name ?? email

  return (
    <DeskShell user={user} active="upload" eyebrow="Team lead" title="Upload leads">
      {loadError && <div className="desk-error" role="alert">The team could not be loaded: {loadError}</div>}
      <section className="desk-card desk-col">
        <h2>1. The list</h2>
        <p className="desk-muted">An Excel or CSV file with column names on the first line: name, company, title, phone, email, country, notes. Phone numbers need the country code.</p>
        <input className="desk-input" type="file" accept=".csv,.xlsx,.xls,text/csv" aria-label="Excel or CSV file" onChange={async e => { const f = e.target.files?.[0]; if (f) { setCsv(await asCsv(f)); changed() } }} />
        <textarea className="desk-input" rows={6} aria-label="Or paste the list" placeholder="Or paste it here" value={csv} onChange={e => { setCsv(e.target.value); changed() }} />
        <div className="desk-two">
          <label className="desk-field">Where the list came from<input className="desk-input" value={source} placeholder="expo, apollo, referral" onChange={e => { setSource(e.target.value); changed() }} /></label>
          <label className="desk-field">Country, if the file has none<input className="desk-input" value={country} onChange={e => { setCountry(e.target.value); changed() }} /></label>
        </div>
      </section>
      <section className="desk-card desk-col">
        <h2>2. Share between</h2>
        {team.length === 0 ? <p className="desk-muted">Add your SDRs under Team and assignment first. You can still upload and assign later.</p> : (
          <div className="desk-row">
            {team.map(m => (
              <label key={m.email} className="desk-check"><input type="checkbox" checked={owners.includes(m.email)} onChange={e => { setOwners(o => (e.target.checked ? [...o, m.email] : o.filter(x => x !== m.email))); changed() }} />{m.name}</label>
            ))}
          </div>
        )}
        <div className="desk-row">
          <button type="button" className="desk-btn" disabled={busy || !csv.trim()} onClick={() => run(true)}>Check the list</button>
          <button type="button" className="desk-btn" data-main="true" disabled={busy || !result || result.saved || !result.added} onClick={() => run(false)}>{busy ? 'Working…' : 'Add these leads'}</button>
        </div>
        {error && <div className="desk-error" role="alert">{error}</div>}
        {result && (
          <div className="desk-note" role="status">
            <strong>{result.saved ? `${result.added} leads added.` : `${result.added} new leads out of ${result.rows} rows. Nothing is saved yet.`}</strong>
            <div>Already in the CRM or repeated: {result.alreadyThere} · No phone or email: {result.noContact} · Our own addresses: {result.ownAddresses} · Unreadable: {result.unreadable}</div>
            {result.shares.length > 0 && <div>{result.shares.map(s => `${nameOf(s.owner)}: ${s.count}`).join(' · ')}</div>}
            {result.ignoredColumns.length > 0 && <div>Columns not used: {result.ignoredColumns.join(', ')}</div>}
            {result.saved && <Link className="desk-btn" href="/desk" style={{ marginTop: 8 }}>See the leads</Link>}
          </div>
        )}
      </section>
    </DeskShell>
  )
}
