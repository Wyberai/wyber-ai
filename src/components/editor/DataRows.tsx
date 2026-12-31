'use client'
// The owner's own rows, read-only. Off unless NEXT_PUBLIC_DATA_BROWSER=on.
import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'

export const DATA_BROWSER_ON = process.env.NEXT_PUBLIC_DATA_BROWSER === 'on'
const DATA_EDIT_ON = process.env.NEXT_PUBLIC_DATA_EDIT === 'on'
const DATA_LOGS_ON = process.env.NEXT_PUBLIC_DATA_LOGS === 'on'

interface View { tables: string[]; table?: string; page: number; rows?: Record<string, string>[]; more?: boolean; extra?: 'files' | 'slow' | 'query' | 'logs' }

export function DataRows({ projectId }: { projectId: string }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [view, setView] = useState<View | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')

  // Old results are cleared, so they are not read as the answer to what just failed. A dropped connection gets our words, not the browser's.
  const failed = (e: unknown) => {
    setError(e instanceof Error && e.name !== 'TypeError' ? e.message : t('rowsFailed'))
    setView(prev => prev?.tables.length ? { tables: prev.tables, page: 0 } : null)
  }

  const load = async (table?: string, page = 0, extra?: 'files' | 'slow') => {
    if (busy) return
    setBusy(true); setError('')
    try {
      const query = new URLSearchParams({ projectId, page: String(page), ...(table ? { table } : {}), ...(extra ? { [extra]: '1' } : {}) })
      const res = await fetch(`/api/database/rows?${query}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || t('rowsFailed'))
      setView(prev => extra ? { tables: prev?.tables ?? [], rows: data[extra], page: 0, extra } : { ...data, table, page })
    } catch (e) {
      failed(e)
    } finally { setBusy(false) }
  }

  const ask = async () => {
    if (busy || !query.trim()) return
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/database/rows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, query }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || t('rowsFailed'))
      setView(prev => ({ tables: prev?.tables ?? [], rows: data.rows, page: 0, extra: 'query' }))
    } catch (e) {
      failed(e)
    } finally { setBusy(false) }
  }

  const change = async (row: Record<string, string>, column: string) => {
    if (busy || !view?.table) return
    // Only the start of a long value is here, so saving an edit of it would lose the rest.
    if (row[column].endsWith('…')) { setError('Only the start of this value is shown. Edit it in Supabase so nothing is lost.'); return }
    const value = window.prompt(`New value for ${column}`, row[column])
    if (value === null || value === row[column]) return
    if (!window.confirm(`Change ${column} from “${row[column]}” to “${value}”?\nThis changes your live data.`)) return
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/database/rows', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, table: view.table, row, column, value }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || t('rowsFailed'))
      setView(prev => prev?.rows ? { ...prev, rows: prev.rows.map(r => r === row ? { ...r, [column]: value } : r) } : prev)
    } catch (e) {
      setError(e instanceof Error && e.name !== 'TypeError' ? e.message : t('rowsFailed'))
    } finally { setBusy(false) }
  }

  const loadLogs = async (source: 'functions' | 'database') => {
    if (busy) return
    setBusy(true); setError('')
    try {
      const res = await fetch(`/api/database/rows?${new URLSearchParams({ projectId, logs: source })}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || t('rowsFailed'))
      setView(prev => ({ tables: prev?.tables ?? [], rows: data.logs, page: 0, extra: 'logs' }))
    } catch (e) {
      failed(e)
    } finally { setBusy(false) }
  }

  // The rows on screen, as a spreadsheet. Text stays text, so nothing in it is run as a formula.
  const toExcel = async () => {
    if (!view?.rows?.length) return
    const XLSX = await import('xlsx')
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(view.rows), (view.table ?? view.extra ?? 'data').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))
    XLSX.writeFile(book, `${view.table ?? view.extra ?? 'data'}.xlsx`)
  }

  const button = { background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, padding: '3px 9px' } as const
  const cell = { border: '1px solid var(--ide-border)', padding: '3px 6px', textAlign: 'left', whiteSpace: 'nowrap', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' } as const
  const columns = Object.keys(view?.rows?.[0] ?? {})
  return (
    <div style={{ padding: '10px 14px', borderTop: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text2)' }}>
      <button type="button" style={button} disabled={busy} onClick={() => load()}>{t('rowsButton')}</button>
      <button type="button" style={{ ...button, marginLeft: 6 }} disabled={busy} onClick={() => load(undefined, 0, 'files')}>{t('filesButton')}</button>
      <button type="button" style={{ ...button, marginLeft: 6 }} disabled={busy} onClick={() => load(undefined, 0, 'slow')}>{t('slowButton')}</button>
      {DATA_LOGS_ON && <button type="button" style={{ ...button, marginLeft: 6 }} disabled={busy} onClick={() => loadLogs('functions')}>Function logs</button>}
      {DATA_LOGS_ON && <button type="button" style={{ ...button, marginLeft: 6 }} disabled={busy} onClick={() => loadLogs('database')}>Database logs</button>}
      <textarea value={query} onChange={e => setQuery(e.target.value)} rows={2} spellCheck={false} aria-label={t('queryLabel')} placeholder={t('queryLabel')}
        style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 8, padding: 6, borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'inherit', fontFamily: 'monospace', fontSize: 12 }} />
      <button type="button" style={{ ...button, marginTop: 6 }} disabled={busy || !query.trim()} onClick={ask}>{t('queryRun')}</button>
      {error && <div role="alert" style={{ marginTop: 6 }}>{error}</div>}
      {view && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {view.tables.map(name => <button key={name} type="button" style={{ ...button, fontWeight: name === view.table ? 700 : 400 }} onClick={() => load(name)}>{name}</button>)}
          </div>
          {!view.extra && !view.tables.length && <div style={{ marginTop: 6 }}>{t('mapNoTables')}</div>}
          {view.extra === 'logs' && !columns.length && <div style={{ marginTop: 6 }}>Nothing logged in the last day.</div>}
          {view.extra === 'files' && !columns.length && <div style={{ marginTop: 6 }}>{t('filesNone')}</div>}
          {(view.table || view.extra === 'query') && !columns.length && <div style={{ marginTop: 6 }}>{t('rowsNone')}</div>}
          {columns.length > 0 && (
            <div style={{ overflow: 'auto', marginTop: 8 }}>
              <table style={{ borderCollapse: 'collapse' }}>
                <thead><tr>{columns.map(c => <th key={c} style={cell}>{c}</th>)}</tr></thead>
                <tbody>{view.rows!.map((r, i) => <tr key={i}>{columns.map(c => <td key={c} style={cell} title={r[c]}>{DATA_EDIT_ON && view.table
                  ? <button type="button" disabled={busy} onClick={() => change(r, c)} aria-label={`Change ${c}`} style={{ all: 'unset', cursor: 'pointer', display: 'block', minWidth: 24, minHeight: 16 }}>{r[c]}</button>
                  : r[c]}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
          {columns.length > 0 && <button type="button" style={{ ...button, marginTop: 8 }} onClick={toExcel}>{t('rowsExcel')}</button>}
          {view.table && (view.page > 0 || view.more) && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <button type="button" style={button} disabled={busy || view.page === 0} onClick={() => load(view.table, view.page - 1)}>{t('rowsBack')}</button>
              <button type="button" style={button} disabled={busy || !view.more} onClick={() => load(view.table, view.page + 1)}>{t('rowsNext')}</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
