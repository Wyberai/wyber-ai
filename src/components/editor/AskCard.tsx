'use client'
import { useState } from 'react'
import type { Ask } from '@/lib/builder-tools/ask'

/** The builder's question with its answers. Pressing one sends it as the next message; typing a reply works too. */
export function AskCard({ ask }: { ask: Ask }) {
  const [picked, setPicked] = useState<string | null>(null)
  return (
    <div role="group" aria-label={ask.question} style={{ border: '1px solid var(--ide-border)', borderRadius: 10, padding: '10px 12px', margin: '6px 0' }}>
      <div style={{ fontWeight: 700, marginBottom: 8 }}>{ask.question}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {ask.options.map(option => (
          <button key={option} type="button" disabled={picked !== null} aria-pressed={picked === option}
            onClick={() => { setPicked(option); window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: option })) }}
            style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--ide-border)', background: picked === option ? 'var(--app-accent)' : 'transparent', color: picked === option ? 'var(--app-on-solid)' : 'var(--ide-text)', cursor: picked === null ? 'pointer' : 'default', fontSize: 12.5 }}>
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}
