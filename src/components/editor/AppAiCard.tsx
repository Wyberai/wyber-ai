'use client'
// Switching on AI inside this app, and what it may cost. Off unless NEXT_PUBLIC_APP_AI=on.
import { useEffect, useState } from 'react'
import { ANSWERS_PER_CREDIT, DEFAULT_DAILY } from '@/lib/app-ai'

export const APP_AI_CARD_ON = process.env.NEXT_PUBLIC_APP_AI === 'on'

export function AppAiCard({ projectId }: { projectId: string }) {
  const [form, setForm] = useState<{ enabled: boolean; dailyLimit: number; instructions: string } | null>(null)
  const [said, setSaid] = useState('')
  useEffect(() => {
    fetch(`/api/projects/${projectId}/app-ai`).then(r => (r.ok ? r.json() : null)).then(setForm).catch(() => {})
  }, [projectId])
  if (!form) return null

  const save = async () => {
    const res = await fetch(`/api/projects/${projectId}/app-ai`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }).catch(() => null)
    setSaid(res?.ok ? 'Saved.' : 'Could not save.')
  }
  const most = Math.ceil((form.dailyLimit || DEFAULT_DAILY) / ANSWERS_PER_CREDIT)
  return (
    <div className="wy-form" style={{ padding: '10px 14px', borderTop: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text2)', display: 'grid', gap: 6 }}>
      <label><input type="checkbox" checked={form.enabled} onChange={e => setForm({ ...form, enabled: e.target.checked })} /> AI inside this app</label>
      <label>Most answers a day <input type="number" min={1} value={form.dailyLimit} onChange={e => setForm({ ...form, dailyLimit: Number(e.target.value) })} style={{ width: 80 }} /></label>
      <div style={{ color: 'var(--ide-text3)' }}>1 credit for every {ANSWERS_PER_CREDIT} answers, from your balance. At this limit, at most {most} credit{most === 1 ? '' : 's'} a day.</div>
      <label>What it should know and how it should answer
        <textarea value={form.instructions} onChange={e => setForm({ ...form, instructions: e.target.value })} rows={4} maxLength={2000} style={{ display: 'block', width: '100%', boxSizing: 'border-box' }} />
      </label>
      <div><button type="button" onClick={save}>Save</button> <span role="status">{said}</span></div>
    </div>
  )
}
