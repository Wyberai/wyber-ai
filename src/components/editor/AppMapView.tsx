'use client'
import { useState } from 'react'
import { appMap } from '@/lib/app-map'

// The map sits in a panel that takes the chat's place, so bring the chat back first and give it a moment to start listening.
const ask = (prompt: string) => {
  window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'chat' }))
  window.dispatchEvent(new CustomEvent('wyber-request-mobile-view', { detail: 'chat' }))
  window.setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: prompt })), 150)
}

/** Screens and tables at a glance. Pressing one puts a request in the chat box, unsent. */
export function AppMapView({ files }: { files: Record<string, { content?: string } | string> }) {
  const [open, setOpen] = useState(false)
  const map = open ? appMap(files) : null
  const item = { display: 'block', width: '100%', textAlign: 'left', padding: '7px 9px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, lineHeight: 1.5, marginTop: 5 } as const
  const title = { fontSize: 11, fontWeight: 700, color: 'var(--ide-text3)', marginTop: 10, textTransform: 'uppercase' } as const
  return (
    <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--ide-border)', flexShrink: 0 }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} style={{ ...item, marginTop: 0, textAlign: 'center', fontWeight: 600 }}>Map of this app</button>
      {map && (
        <>
          <div style={title}>Screens</div>
          {!map.screens.length && <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>No separate screens found.</div>}
          {map.screens.map(s => <button key={s} type="button" style={item} onClick={() => ask(`On the ${s} screen, `)}>{s}</button>)}
          <div style={title}>Tables, from the project’s SQL</div>
          {!map.tables.length && <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>No tables found.</div>}
          {map.tables.map(t => (
            <button key={t.table} type="button" style={item} onClick={() => ask(`In the ${t.table} table, `)}>
              <strong style={{ color: 'var(--ide-text)' }}>{t.table}</strong> · {t.columns.join(', ')}<br />
              {!t.locked ? <span style={{ color: 'var(--ide-red)' }}>No row rules turned on</span> : t.rules.length ? t.rules.join('; ') : 'Locked: no rule lets anyone in from the app'}
            </button>
          ))}
        </>
      )}
    </div>
  )
}
