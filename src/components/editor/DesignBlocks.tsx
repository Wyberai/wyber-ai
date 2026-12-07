'use client'
// Our own components in the editor: swap a section for another design, or add a block, in one click. No AI, no credits.
import { useMemo, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { persistProjectFiles } from '@/lib/persist-project'
import { GALLERY, GALLERY_CATEGORIES, requestFor, type GalleryCategory, type GalleryOption } from '@/lib/component-gallery'
import { addBlock, sectionsOnPage, swapSection, type BlockResult, type Files } from '@/lib/design-blocks'

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 8 } as const
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const

export function DesignBlocks() {
  const files = useEditorStore(s => s.files) as unknown as Files
  const building = useEditorStore(s => s.isGenerating)
  const [category, setCategory] = useState<GalleryCategory>('Features')
  const [message, setMessage] = useState<{ bad: boolean; text: string; ask?: GalleryOption } | null>(null)
  const placed = useMemo(() => sectionsOnPage(files), [files])
  const built = Boolean(files['src/App.tsx'] ?? files['src/App.jsx'])

  const apply = async (result: BlockResult, option: GalleryOption) => {
    if (!result.ok) { setMessage({ bad: true, text: result.reason, ask: option }); return }
    const store = useEditorStore.getState()
    store.pushCheckpoint(`Before changing to ${option.label}`)
    const next: Record<string, unknown> = { ...store.files }
    for (const [path, content] of Object.entries(result.written)) next[path] = { path, content, language: 'typescript' }
    store.setFiles(next as never)
    const saved = store.project?.id ? await persistProjectFiles(store.project.id, next as never, store.project.userId) : false
    setMessage(saved ? { bad: false, text: result.note } : { bad: true, text: 'The change is on this screen but has not been saved yet. Keep this tab open.' })
  }
  const ask = (option: GalleryOption) => {
    window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'chat' }))
    // The chat panel mounts first, then the request is put in its box. It is not sent: sending costs credits, so the person presses send.
    setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: requestFor(option) })), 400)
  }

  if (!built) return <div style={{ padding: 16, fontSize: 13, color: 'var(--ide-text3)' }}>Components can be used once your web page is built.</div>

  return (
    <div style={{ padding: 14, fontSize: 13, color: 'var(--ide-text)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
        <strong style={{ fontSize: 14 }}>Components</strong>
        <a href="/components" target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--accent)' }}>See them running</a>
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 }}>Swap or add with one click. No credits. Undo from History.</p>
      {message && (
        <div role={message.bad ? 'alert' : 'status'} style={{ ...box, borderColor: message.bad ? 'rgba(245,158,11,0.5)' : 'rgba(34,197,94,0.4)' }}>
          {message.text}
          {message.ask && <div style={{ marginTop: 8 }}><button type="button" style={small} onClick={() => ask(message.ask!)}>Put the request in the chat</button></div>}
        </div>
      )}

      {placed.length > 0 && (<>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ide-text2)', margin: '8px 0 6px' }}>On your page: swap the design</div>
        {placed.map(p => (
          <div key={`${p.file}:${p.option.id}`} style={box}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>{p.option.label}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {p.others.map(o => (
                <button key={o.id} type="button" style={small} title={o.blurb} disabled={building} onClick={() => apply(swapSection(files, p.file, p.option.id, o.id), o)}>
                  {o.label.split(': ')[1] ?? o.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </>)}

      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ide-text2)', margin: '14px 0 6px' }}>Add to your page</div>
      <select aria-label="Kind of component" value={category} onChange={e => setCategory(e.target.value as GalleryCategory)} style={{ width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, marginBottom: 8, fontFamily: 'inherit' }}>
        {GALLERY_CATEGORIES.filter(c => c !== 'Header' && c !== 'Footer').map(c => <option key={c} value={c}>{c}</option>)}
      </select>
      {GALLERY.filter(o => o.category === category).map(o => (
        <div key={o.id} style={{ ...box, display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{o.label}</div>
            <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.45 }}>{o.blurb}</div>
          </div>
          <button type="button" style={small} disabled={building} onClick={() => apply(addBlock(files, o.id), o)}>Add</button>
        </div>
      ))}
    </div>
  )
}
