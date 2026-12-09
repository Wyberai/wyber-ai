'use client'
// The list shown once an app has sign-in: what we already did, and what only the owner can do, each with the page that does it.
import { useCallback, useEffect, useState } from 'react'
import type { SetupStep } from '@/lib/setup-guide'

const MARK = { done: { sign: '✓', colour: '#86efac' }, todo: { sign: '!', colour: '#fcd34d' }, check: { sign: '?', colour: '#fcd34d' }, tip: { sign: 'i', colour: '#93c5fd' } } as const
const button = { padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: 'none', color: '#d6d6e0', fontSize: 12, fontWeight: 600, cursor: 'pointer', textDecoration: 'none', display: 'inline-block' } as const

export function SetupGuide({ projectId }: { projectId: string }) {
  const [steps, setSteps] = useState<SetupStep[] | null>(null)
  const [busy, setBusy] = useState(true)
  const [copied, setCopied] = useState(false)

  const read = useCallback(async () => {
    setBusy(true)
    try {
      const res = await fetch(`/api/connectors/supabase/setup?projectId=${encodeURIComponent(projectId)}`)
      setSteps(res.ok ? (await res.json()).steps : [])
    } catch { setSteps([]) }
    finally { setBusy(false) }
  }, [projectId])
  useEffect(() => { read() }, [read])

  if (!steps) return <p role="status" style={{ fontSize: 12, color: '#9a9aae' }}>Checking what is left to set up…</p>
  if (!steps.length) return null
  const left = steps.filter(s => s.state === 'todo' || s.state === 'check').length
  return (
    <section aria-label="Before you share your app" style={{ marginBottom: 14 }}>
      <strong style={{ display: 'block', color: '#f0f0f5', fontSize: 14, marginBottom: 8 }}>
        {left ? `Before you share it: ${left} thing${left > 1 ? 's' : ''} left` : 'Sign-up is ready for real people'}
      </strong>
      {steps.map(step => (
        <div key={step.id} style={{ display: 'flex', gap: 10, padding: '10px 0', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <span aria-hidden style={{ color: MARK[step.state].colour, fontWeight: 800, width: 12, flexShrink: 0 }}>{MARK[step.state].sign}</span>
          <div style={{ fontSize: 12, color: '#c4c4d0', lineHeight: 1.55 }}>
            <div style={{ color: '#f0f0f5', fontWeight: 600 }}>{step.title}</div>
            {step.detail}
            {(step.links || step.copy) && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {step.copy && <button type="button" style={button} onClick={async () => { try { await navigator.clipboard.writeText(step.copy!); setCopied(true) } catch { /* the address is on the publish screen */ } }}>{copied ? 'Copied' : 'Copy my app’s address'}</button>}
                {step.links?.map(link => <a key={link.href} style={button} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>)}
              </div>
            )}
          </div>
        </div>
      ))}
      <button type="button" style={button} disabled={busy} onClick={read}>{busy ? 'Checking…' : 'I changed it: check again'}</button>
    </section>
  )
}
