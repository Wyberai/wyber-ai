'use client'
// The list shown once an app has sign-in: what we already did, and what only the owner can do, each with the page that does it.
import { useCallback, useEffect, useState } from 'react'
import type { SetupStep } from '@/lib/setup-guide'

const MARK = { done: { sign: '✓', colour: 'var(--app-ok)' }, todo: { sign: '!', colour: 'var(--app-warn)' }, check: { sign: '?', colour: 'var(--app-warn)' }, tip: { sign: 'i', colour: 'var(--app-accent)' } } as const
const button = { padding: '6px 10px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 14%, transparent)', background: 'none', color: 'var(--app-text-2)', fontSize: 12, fontWeight: 600, cursor: 'pointer', textDecoration: 'none', display: 'inline-block' } as const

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
      <strong style={{ display: 'block', color: 'var(--app-text)', fontSize: 14, marginBottom: 8 }}>
        {left ? `Before you share it: ${left} thing${left > 1 ? 's' : ''} left` : 'Sign-up is ready for real people'}
      </strong>
      {steps.map(step => (
        <div key={step.id} style={{ display: 'flex', gap: 10, padding: '10px 0', borderTop: '1px solid color-mix(in srgb, var(--app-text) 14%, transparent)' }}>
          <span aria-hidden style={{ color: MARK[step.state].colour, fontWeight: 800, width: 12, flexShrink: 0 }}>{MARK[step.state].sign}</span>
          <div style={{ fontSize: 12, color: 'var(--app-text-2)', lineHeight: 1.55 }}>
            <div style={{ color: 'var(--app-text)', fontWeight: 600 }}>{step.title}</div>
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
