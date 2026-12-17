'use client'
// Our own components in the editor: look at one running, then swap or add it with one click. No AI is used; each costs a few credits once
// per project (lib/block-price), charged by the server. Phone apps get their own set.
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useEditorStore } from '@/store/editor'
import { isPhoneProject } from '@/lib/is-phone-project'
import { GALLERY, GALLERY_CATEGORIES, kindsOf, previewFilesFor, defaultLook, requestFor, type GalleryCategory, type GalleryOption } from '@/lib/component-gallery'
import type { WebKind } from '@/lib/ui-more'
import { sectionsOnPage, type Files } from '@/lib/design-blocks'
import { blockPrice } from '@/lib/block-price'
import { thumbUrl } from '@/lib/gallery-thumb'
import { NATIVE_BLOCKS, nativePrice } from '@/lib/native-blocks'
import { TAKES_VIDEO } from '@/lib/hero-replace'

const DesignPreview = dynamic(() => import('@/components/gallery/DesignPreview'), { ssr: false })

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 8 } as const
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const
const field = { width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' } as const

type Message = { bad: boolean; text: string; ask?: string }
type Look = GalleryOption | null

/** The picture of one design, so it can be judged before it is added. Hidden when there is none. */
function Shot({ id, height = 110 }: { id: string; height?: number }) {
  const [ok, setOk] = useState(true)
  if (!ok) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(id)} alt="" loading="lazy" onError={() => setOk(false)} style={{ display: 'block', width: '100%', height, objectFit: 'cover', objectPosition: 'top', borderRadius: 6, border: '1px solid var(--ide-border)', marginBottom: 6, background: 'var(--ide-bg2)' }} />
}

export function DesignBlocks() {
  const files = useEditorStore(s => s.files) as unknown as Files
  const project = useEditorStore(s => s.project)
  const building = useEditorStore(s => s.isGenerating)
  const setCredits = useEditorStore(s => s.setCredits)
  const phone = isPhoneProject(project, files)
  const software = project?.project_type === 'saas' || Boolean(files['src/Site.tsx'])
  // Only what suits this kind of project is listed: a website sees website pieces, a web app sees app screens, software sees both.
  const kind: WebKind = software ? 'saas' : project?.project_type === 'website' ? 'website' : 'app'
  const visible = useCallback((o: GalleryOption) => kindsOf(o).includes(kind) && (software || o.category !== 'AI features'), [kind, software])
  const [category, setCategory] = useState<GalleryCategory>('Video and motion heroes')
  const [owned, setOwned] = useState<string[]>([])
  // Kept while the browser tab is open, so changing panels does not lose it.
  const [video, setVideo] = useState(() => { try { return sessionStorage.getItem(`wyber-video-${useEditorStore.getState().project?.id}`) ?? '' } catch { return '' } })
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState<Message | null>(null)
  const [look, setLook] = useState<Look>(null)
  const placed = useMemo(() => (phone ? [] : sectionsOnPage(files)), [files, phone])
  // Header and Footer are swapped on the page, not added; a kind with nothing to offer in the chosen group falls back to the first that has something.
  const categories = useMemo(() => GALLERY_CATEGORIES.filter(c => c !== 'Header' && c !== 'Footer' && GALLERY.some(o => o.category === c && visible(o))), [visible])
  const shownCategory = categories.includes(category) ? category : (categories[0] ?? category)
  const built = phone ? Boolean(files['App.tsx']) : Boolean(files['src/App.tsx'] ?? files['src/App.jsx'])
  const projectId = project?.id
  useEffect(() => { try { if (projectId) sessionStorage.setItem(`wyber-video-${projectId}`, video) } catch { /* private mode */ } }, [video, projectId])

  useEffect(() => {
    if (!projectId) return
    fetch(`/api/projects/blocks?projectId=${encodeURIComponent(projectId)}`).then(r => r.json()).then(d => Array.isArray(d.owned) && setOwned(d.owned)).catch(() => undefined)
  }, [projectId])

  const price = useCallback((id: string, cost: number) => (owned.includes(id) ? 'Free' : `${cost} cr`), [owned])

  const apply = async (id: string, swap?: { file: string; from: string }, request?: string) => {
    if (!projectId || busy) return
    setBusy(id); setMessage(null)
    try {
      const store = useEditorStore.getState()
      const pages: Record<string, string> = {}
      for (const [path, file] of Object.entries(store.files as unknown as Record<string, { content?: string }>)) {
        if (/\.(tsx|jsx)$/.test(path) && !path.includes('wyber-') && typeof file?.content === 'string') pages[path] = file.content
      }
      const res = await fetch('/api/projects/blocks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, id, swap, video: video.trim() || undefined, files: pages }) })
      const data = await res.json()
      if (!res.ok) { setMessage({ bad: true, text: data.error || 'That did not work. Nothing was charged.', ask: data.ask ? request : undefined }); return }
      store.pushCheckpoint('Before adding a component')
      const next: Record<string, unknown> = { ...useEditorStore.getState().files }
      for (const [path, content] of Object.entries(data.written as Record<string, string>)) next[path] = { path, content, language: 'typescript' }
      store.setFiles(next as never)
      if (typeof data.creditsRemaining === 'number') setCredits(data.creditsRemaining)
      setOwned(o => (o.includes(id) ? o : [...o, id]))
      setMessage({ bad: false, text: data.cost ? `${data.note} ${data.cost} credits used.` : data.note })
    } catch { setMessage({ bad: true, text: 'Could not reach the server. Nothing was changed.' }) }
    finally { setBusy('') }
  }

  // The request is put in the chat box, not sent: sending costs credits, so the person presses send.
  const ask = (request: string) => {
    window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'chat' }))
    setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: request })), 400)
  }

  const uploadVideo = async (file: File) => {
    if (!/^video\/(mp4|webm|quicktime)$/.test(file.type) || file.size > 25 * 1024 * 1024) { setMessage({ bad: true, text: 'Use an MP4 or WebM video under 25 MB. Short loops of 5 to 15 seconds work best.' }); return }
    setBusy('video'); setMessage(null)
    try {
      const { createClient } = await import('@/lib/supabase/client')
      const supabase = createClient()
      const path = `${projectId}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const { error } = await supabase.storage.from('project-assets').upload(path, file, { contentType: file.type, upsert: false })
      if (error) throw error
      setVideo(supabase.storage.from('project-assets').getPublicUrl(path).data.publicUrl)
      setMessage({ bad: false, text: 'Video uploaded. Now pick a video design below.' })
    } catch { setMessage({ bad: true, text: 'The upload did not work. Try a smaller file, or paste a link to your video.' }) }
    finally { setBusy('') }
  }

  if (!built) return <div style={{ padding: 16, fontSize: 13, color: 'var(--ide-text3)' }}>Components can be used once your {phone ? 'app' : 'page'} is built.</div>

  const button = (id: string, label: string, cost: number, onClick: () => void, title?: string) => (
    <button key={id} type="button" style={small} title={title} disabled={building || !!busy} onClick={onClick}>
      {busy === id ? 'Working…' : label} <span style={{ color: 'var(--ide-text3)', fontWeight: 500 }}>{price(id, cost)}</span>
    </button>
  )

  return (
    <div style={{ padding: 14, fontSize: 13, color: 'var(--ide-text)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
        <strong style={{ fontSize: 14 }}>Components</strong>
        <span style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{phone ? NATIVE_BLOCKS.length : GALLERY.filter(visible).length} to choose from</span>
        {!phone && <a href="/components" target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--accent)', marginLeft: 'auto' }}>Full gallery</a>}
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 }}>New pieces are written for your business; no prices or reviews are made up. You pay once per component in this project. Undo from History is free.</p>
      {message && (
        <div role={message.bad ? 'alert' : 'status'} style={{ ...box, position: 'sticky', top: 0, zIndex: 5, background: 'var(--ide-bg, #0d0d14)', borderColor: message.bad ? 'rgba(245,158,11,0.5)' : 'rgba(34,197,94,0.4)' }}>
          {message.text}
          {message.ask && <div style={{ marginTop: 8 }}><button type="button" style={small} onClick={() => ask(message.ask!)}>Put the request in the chat</button></div>}
        </div>
      )}

      {phone ? NATIVE_BLOCKS.map(b => (
        <div key={b.id} style={{ ...box, display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{b.label}</div>
            <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.45 }}>{b.blurb}</div>
          </div>
          {button(b.id, 'Add', nativePrice(b), () => apply(b.id, undefined, `Add a "${b.label}" component to my home screen. ${b.blurb}`))}
        </div>
      )) : (<>
        <div style={box}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Your video, for video designs</div>
          <input aria-label="Link to your video" placeholder="Paste an https link ending .mp4" value={video} onChange={e => setVideo(e.target.value)} style={field} />
          <label style={{ ...small, display: 'inline-block', marginTop: 6 }}>
            {busy === 'video' ? 'Uploading…' : 'Upload a video'}
            <input type="file" accept="video/mp4,video/webm,video/quicktime" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadVideo(f); e.target.value = '' }} />
          </label>
        </div>

        {placed.length > 0 && (<>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ide-text2)', margin: '10px 0 6px' }}>On your page: swap the design</div>
          {placed.map(p => (
            <div key={`${p.file}:${p.option.id}`} style={box}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>{p.option.label}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {TAKES_VIDEO.has(p.option.id) && video.trim() && (
                  <button type="button" style={{ ...small, borderColor: 'var(--accent)' }} disabled={building || !!busy} onClick={() => apply(p.option.id, { file: p.file, from: p.option.id })}>Use this video here <span style={{ color: 'var(--ide-text3)', fontWeight: 500 }}>Free</span></button>
                )}
                {p.others.map(o => (
                  <div key={o.id} style={{ width: 'calc(50% - 3px)' }}>
                    <Shot id={o.id} height={64} />
                    {button(o.id, o.label.split(': ')[1] ?? o.label, blockPrice(o.category, o.id),() => apply(o.id, { file: p.file, from: p.option.id }, requestFor(o)), o.blurb)}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </>)}

        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ide-text2)', margin: '14px 0 6px' }}>Add to your page</div>
        <select aria-label="Kind of component" value={shownCategory} onChange={e => { setCategory(e.target.value as GalleryCategory); setLook(null) }} style={{ ...field, marginBottom: 8 }}>
          {categories.map(c => <option key={c} value={c}>{c} ({GALLERY.filter(o => o.category === c && visible(o)).length})</option>)}
        </select>
        {GALLERY.filter(o => o.category === shownCategory && visible(o)).map(o => (
          <div key={o.id} style={box}>
            <Shot id={o.id} height={130} />
            <div style={{ fontWeight: 600 }}>{o.label}</div>
            <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.45, marginBottom: 8 }}>{o.blurb}{video.trim() && TAKES_VIDEO.has(o.id) ? ' Will use your video.' : ''}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" style={small} aria-expanded={look?.id === o.id} onClick={() => setLook(look?.id === o.id ? null : o)}>{look?.id === o.id ? 'Hide' : 'See it'}</button>
              {button(o.id, 'Add', blockPrice(o.category, o.id), () => apply(o.id, undefined, requestFor(o)))}
            </div>
            {look?.id === o.id && <div style={{ maxHeight: 340, marginTop: 8, borderRadius: 8, overflow: 'auto', border: '1px solid var(--ide-border)' }}><DesignPreview id={o.id} files={previewFilesFor(o)} palette={defaultLook(o).palette} mode={defaultLook(o).mode} device={760} startHeight={560} /></div>}
          </div>
        ))}
      </>)}
    </div>
  )
}
