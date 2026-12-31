'use client'
// "Work on a copy", and in the copy "Bring changes back". The merge itself is lib/merge-files.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { useEditorStore } from '@/store/editor'
import { createClient } from '@/lib/supabase/client'
import { mergeProjects, type Files, type Merge } from '@/lib/merge-files'
import { baseFiles, contentsOf, makeSideCopy, saveBase, sideInfo, writeOriginal, type SideInfo } from '@/lib/side-copy'

async function readProject(id: string) {
  const { data, error } = await createClient().from('projects').select('files, updated_at').eq('id', id).single()
  if (error || !data) throw new Error('The project could not be read.')
  return data as { files: Record<string, { content?: string }>; updated_at: string }
}

interface Pending { base: Files; original: Files; copy: Files; updatedAt: string; merge: Merge }

export function SideCopyBar({ projectId, busy }: { projectId: string; busy: boolean }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [info, setInfo] = useState<SideInfo | null>(null)
  const [copyId, setCopyId] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [takeCopy, setTakeCopy] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    let live = true
    setInfo(null); setCopyId(''); setPending(null); setNote('')
    sideInfo(projectId).then(found => { if (live) setInfo(found) }).catch(() => {})
    return () => { live = false }
  }, [projectId])

  const run = async (task: () => Promise<void>) => {
    if (working || busy) return
    setWorking(true); setNote('')
    try { await task() } catch (e) { setNote(e instanceof Error ? e.message : t('sideFailed')) } finally { setWorking(false) }
  }

  const apply = async (p: Pending, chosen: Set<string>) => {
    const merge = mergeProjects(p.base, p.original, p.copy, chosen)
    if (merge.changed.length) await writeOriginal(info!.originalId, p.original, merge.files, p.updatedAt)
    setPending(null); setNote(t(merge.changed.length ? 'sideDone' : 'sideNothing'))
    // Next time only what changes from here counts. If this cannot be saved, the next bring asks more than it needs to.
    await saveBase(projectId, info!.originalId, p.copy, '').then(() => sideInfo(projectId)).then(found => { if (found) setInfo(found) }).catch(() => {})
  }

  const bring = async () => {
    const [base, original] = await Promise.all([baseFiles(projectId, info!), readProject(info!.originalId)])
    const next = { base, original: contentsOf(original.files), copy: contentsOf(useEditorStore.getState().files as Record<string, { content?: string }>), updatedAt: original.updated_at }
    const merge = mergeProjects(next.base, next.original, next.copy)
    if (merge.conflicts.length) { setTakeCopy(new Set()); setPending({ ...next, merge }); return }
    await apply({ ...next, merge }, new Set())
  }

  const button = { padding: '3px 10px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, fontWeight: 600 } as const

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '5px 10px', borderBottom: '1px solid var(--ide-border)', flex: '1 1 auto', fontSize: 12, color: 'var(--ide-text3)', flexShrink: 0 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        {info ? (
          <>
            <span style={{ color: 'var(--app-accent)', fontWeight: 700 }}>{t('sideOf')}</span>
            <button type="button" style={button} disabled={working || busy} onClick={() => run(bring)}>{t('sideBring')}</button>
          </>
        ) : copyId ? (
          <a href={`/project/${copyId}`} target="_blank" rel="noopener" style={{ ...button, textDecoration: 'none' }}>{t('sideOpen')}</a>
        ) : (
          <button type="button" style={button} disabled={working || busy} title={t('sideTooltip')} onClick={() => run(async () => { setCopyId(await makeSideCopy(projectId, async id => (await readProject(id)).files)) })}>{t('sideMake')}</button>
        )}
        {note && <span role="status">{note}</span>}
      </div>
      {pending && (
        <div style={{ maxHeight: 160, overflow: 'auto' }}>
          <div style={{ color: 'var(--ide-text)' }}>{t('sideConflicts')}</div>
          {pending.merge.conflicts.map(path => (
            <label key={path} style={{ display: 'flex', gap: 6, marginTop: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={takeCopy.has(path)} onChange={e => setTakeCopy(prev => { const next = new Set(prev); if (e.target.checked) next.add(path); else next.delete(path); return next })} />
              <span style={{ wordBreak: 'break-all' }}>{path}: {takeCopy.has(path) ? t('sideUseCopy') : t('sideKeepOriginal')}</span>
            </label>
          ))}
          <button type="button" style={{ ...button, marginTop: 6 }} disabled={working || busy} onClick={() => run(() => apply(pending, takeCopy))}>{t('sideBring')}</button>
        </div>
      )}
    </div>
  )
}
