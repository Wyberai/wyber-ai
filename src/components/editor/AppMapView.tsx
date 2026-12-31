'use client'
import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { appMap } from '@/lib/app-map'
import { AppDiagram } from './AppDiagram'

// The map sits in a panel that takes the chat's place, so bring the chat back first and give it a moment to start listening.
const ask = (prompt: string) => {
  window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'chat' }))
  window.dispatchEvent(new CustomEvent('wyber-request-mobile-view', { detail: 'chat' }))
  window.setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: prompt })), 150)
}

/** Screens and tables at a glance. Pressing one puts a request in the chat box, unsent. */
export function AppMapView({ files }: { files: Record<string, { content?: string } | string> }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [open, setOpen] = useState(false)
  const map = open ? appMap(files) : null
  const item = { display: 'block', width: '100%', textAlign: 'left', padding: '7px 9px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, lineHeight: 1.5, marginTop: 5 } as const
  const title = { fontSize: 11, fontWeight: 700, color: 'var(--ide-text3)', marginTop: 10, textTransform: 'uppercase' } as const
  return (
    <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--ide-border)', flexShrink: 0 }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} style={{ ...item, marginTop: 0, textAlign: 'center', fontWeight: 600 }}>{t('mapButton')}</button>
      {map && (
        <>
          <div style={title}>{t('mapScreens')}</div>
          {!map.screens.length && <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{t('mapNoScreens')}</div>}
          {map.screens.map(s => <button key={s} type="button" style={item} onClick={() => ask(`On the ${s} screen, `)}>{s}</button>)}
          <div style={title}>{t('mapTables')}</div>
          <AppDiagram tables={map.tables} onPick={name => ask(`In the ${name} table, `)} />
          {!map.tables.length && <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{t('mapNoTables')}</div>}
          {map.tables.map(row => (
            <button key={row.table} type="button" style={item} onClick={() => ask(`In the ${row.table} table, `)}>
              <strong style={{ color: 'var(--ide-text)' }}>{row.table}</strong> · {row.columns.join(', ')}<br />
              {!row.locked ? <span style={{ color: 'var(--ide-red)' }}>{t('mapNoRules')}</span> : row.rules.length ? row.rules.join('; ') : t('mapLocked')}
            </button>
          ))}
        </>
      )}
    </div>
  )
}
