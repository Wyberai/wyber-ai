'use client'
import { useEffect, useState } from 'react'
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
export function AppMapView({ files, projectId }: { files: Record<string, { content?: string } | string>; projectId?: string }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [open, setOpen] = useState(false)
  const map = open ? appMap(files) : null
  const [links, setLinks] = useState<{ services: string[]; people: string[] | null }>({ services: [], people: null })
  useEffect(() => {
    if (!open || !projectId) return
    let live = true
    const get = (url: string) => fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null)
    Promise.all([get(`/api/connectors?projectId=${encodeURIComponent(projectId)}`), get(`/api/projects/${encodeURIComponent(projectId)}/collaborators`)]).then(([c, p]) => {
      if (!live) return
      setLinks({
        services: (c?.connectors ?? []).map((x: { service: string }) => x.service),
        // Only the owner is told who else has access; for anyone else the list is left out, not shown as empty.
        people: p ? (p.collaborators ?? []).map((x: { collaborator_email: string; role: string; status: string }) => `${x.collaborator_email} · ${x.role} · ${x.status}`) : null,
      })
    })
    return () => { live = false }
  }, [open, projectId])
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
          {links.services.length > 0 && (
            <>
              <div style={title}>{t('mapServices')}</div>
              {links.services.map(name => <div key={name} style={{ ...item, cursor: 'default' }}>{name}</div>)}
            </>
          )}
          {links.people && (
            <>
              <div style={title}>{t('mapPeople')}</div>
              {!links.people.length && <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{t('mapOnlyYou')}</div>}
              {links.people.map(p => <div key={p} style={{ ...item, cursor: 'default' }}>{p}</div>)}
            </>
          )}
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
