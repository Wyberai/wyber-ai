'use client'
import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { searchChat, type Said } from '@/lib/search-chat'

/** Search what was said in this project. Press a result to read the whole message. */
export function ChatSearch({ messages, onClose }: { messages: Said[]; onClose: () => void }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const hits = searchChat(messages, query)
  return (
    <div style={{ borderBottom: '1px solid var(--ide-border)', padding: '8px 10px', maxHeight: 260, overflowY: 'auto', flexShrink: 0 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input autoFocus value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') onClose() }}
          placeholder={t('chatSearchLabel')} aria-label={t('chatSearchLabel')}
          style={{ flex: 1, padding: '6px 9px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text)', fontSize: 13 }} />
        <button type="button" onClick={onClose} aria-label={t('chatSearchClose')} style={{ background: 'none', border: 'none', color: 'var(--ide-text3)', cursor: 'pointer', fontSize: 15 }}>×</button>
      </div>
      {query.trim().length >= 2 && !hits.length && <div style={{ fontSize: 12, color: 'var(--ide-text3)', marginTop: 8 }}>{t('chatSearchNothing')}</div>}
      {hits.map(h => (
        <button key={h.id} type="button" onClick={() => setOpen(open === h.id ? null : h.id)} aria-expanded={open === h.id}
          style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', borderTop: '1px solid var(--ide-border)', padding: '7px 2px', color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12.5, lineHeight: 1.5 }}>
          <span style={{ color: 'var(--ide-text3)', fontSize: 11 }}>{h.role === 'user' ? t('chatSearchYou') : 'WyberAi'} · {new Date(h.timestamp).toLocaleDateString()}</span><br />
          {open === h.id ? h.full : <>{h.before}<strong style={{ color: 'var(--ide-text)' }}>{h.match}</strong>{h.after}</>}
        </button>
      ))}
    </div>
  )
}
