'use client'
// Start an app from photos of a paper register: read them, let the owner correct the table, then build around its columns.
import { useState, type CSSProperties } from 'react'
import { buildPrompt, MAX_PHOTOS, recordsFile, type Table } from '@/lib/register/table'

const btn: CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--app-text)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13 }
const main: CSSProperties = { ...btn, border: 0, background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontWeight: 700 }

/** A phone photo is several megabytes; a register is still readable at this size. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}

export function RegisterStart() {
  const [table, setTable] = useState<Table | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const read = async (files: FileList | null) => {
    if (!files?.length) return
    if (files.length > MAX_PHOTOS) { setProblem(`Choose up to ${MAX_PHOTOS} photos.`); return }
    setBusy(true); setProblem('')
    try {
      const photos = await Promise.all(Array.from(files, shrink))
      const res = await fetch('/api/register/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photos }) })
      const data = await res.json()
      if (!res.ok) setProblem(data.error || 'Reading failed. Try again.')
      else setTable(data.table)
    } catch { setProblem('Those photos could not be read. Check your connection and try again.') }
    finally { setBusy(false) }
  }

  const change = (r: number, c: number, value: string) => setTable(t => t && ({
    ...t, rows: t.rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? value : cell)) : row)), unsure: t.unsure.filter(k => k !== `${r}:${c}`),
  }))
  // Marks are by row number, so they move up with the rows below the removed one.
  const remove = (r: number) => setTable(t => t && ({
    ...t, rows: t.rows.filter((_, i) => i !== r),
    unsure: t.unsure.flatMap(k => { const [i, c] = k.split(':').map(Number); return i === r ? [] : [`${i > r ? i - 1 : i}:${c}`] }),
  }))

  const build = () => {
    if (!table?.rows.length) return
    const url = URL.createObjectURL(new Blob([recordsFile(table)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url; a.download = 'my-register.json'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: buildPrompt(table) }))
    setOpen(false); setTable(null)
  }

  return (
    <>
      <button type="button" style={{ ...btn, margin: '8px 10px 0' }} onClick={() => setOpen(true)}>📒 Start from my paper register</button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Start from your register" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
          <div style={{ background: 'var(--app-surface)', color: 'var(--app-text)', borderRadius: 14, width: 'min(900px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', gap: 12, padding: 18 }}>
            <strong style={{ fontSize: 17 }}>{table ? table.title : 'Start from your register'}</strong>
            {!table ? (
              <>
                <p style={{ margin: 0, fontSize: 13 }}>Take up to {MAX_PHOTOS} photos of the pages, straight on and in good light. You check what was read before anything is built.</p>
                <input type="file" accept="image/*" multiple disabled={busy} onChange={e => read(e.target.files)} aria-label="Photos of your register" />
                {busy && <p role="status" style={{ margin: 0, fontSize: 13 }}>Reading your pages. This can take a minute.</p>}
              </>
            ) : (
              <>
                <p style={{ margin: 0, fontSize: 13 }}>{table.rows.length} lines read. Check the highlighted ones. Your records are not put into the app&apos;s code: you get them as a file, and load it with &quot;Load my register&quot; in the app.</p>
                <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
                  <table style={{ borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead><tr>{table.columns.map(c => <th key={c} style={{ textAlign: 'left', padding: 4 }}>{c}</th>)}<th /></tr></thead>
                    <tbody>
                      {table.rows.map((row, r) => (
                        <tr key={r}>
                          {row.map((cell, c) => (
                            <td key={c} style={{ padding: 2 }}>
                              <input value={cell} aria-label={`${table.columns[c]}, line ${r + 1}`} onChange={e => change(r, c, e.target.value)}
                                style={{ width: 130, padding: '5px 7px', borderRadius: 6, color: 'var(--app-text)', border: '1px solid var(--ide-border)', background: table.unsure.includes(`${r}:${c}`) ? 'color-mix(in srgb, var(--app-warn) 30%, transparent)' : 'none' }} />
                            </td>
                          ))}
                          <td><button type="button" style={{ ...btn, padding: '4px 8px' }} onClick={() => remove(r)} aria-label={`Remove line ${r + 1}`}>✕</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {problem && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--app-warn)' }}>{problem}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" style={btn} disabled={busy} onClick={() => { setOpen(false); setTable(null); setProblem('') }}>Cancel</button>
              {table && <button type="button" style={main} disabled={!table.rows.length} onClick={build}>Build my app</button>}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
