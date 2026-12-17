'use client'
import { useEffect, useState } from 'react'
import { plural } from '@/lib/plural'

/**
 * Under Version history, for a project with its own database: restoring a version brings back the app's files only; the data customers entered
 * is not touched. Says so, and leads to the data snapshots where the data can be put back as it was.
 */
export function HistoryDataNote({ projectId }: { projectId: string }) {
  const [info, setInfo] = useState<{ count: number } | null>(null)
  useEffect(() => {
    let live = true
    fetch(`/api/data-snapshots?projectId=${encodeURIComponent(projectId)}`).then(r => (r.ok ? r.json() : null)).then(j => { if (live && j?.connected) setInfo({ count: Array.isArray(j.snapshots) ? j.snapshots.length : 0 }) }).catch(() => {})
    return () => { live = false }
  }, [projectId])
  if (!info) return null
  return (
    <div role="note" style={{ margin: '8px 12px 0', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--ide-border)', fontSize: 12, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
      Restoring a version brings back your app&apos;s <b>files</b> only. The data your customers entered in your database stays as it is.{' '}
      {info.count > 0 ? `You have ${plural(info.count, 'data snapshot')} that can put it back as it was. ` : 'Take a data snapshot first if you may want to go back. '}
      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'cloud' }))}
        style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent, var(--app-accent))', cursor: 'pointer', font: 'inherit', textDecoration: 'underline' }}>Open data snapshots</button>
    </div>
  )
}
