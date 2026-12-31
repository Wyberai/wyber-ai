'use client'
import { useState } from 'react'
import { StartBuildButton } from '../build/StartBuildButton'
import { MAX_IDEA } from '@/lib/build-link'

export function IdeaForm({ idea }: { idea: string }) {
  const [text, setText] = useState(idea)
  return (
    <>
      <textarea value={text} onChange={e => setText(e.target.value)} maxLength={MAX_IDEA} rows={8} aria-label="What to build" placeholder="Describe the app you want"
        style={{ width: '100%', padding: 12, borderRadius: 10, border: '1px solid var(--app-border)', background: 'var(--app-surface)', color: 'var(--app-text)', fontSize: 14, lineHeight: 1.6, marginBottom: 12 }} />
      {text.trim() && <StartBuildButton prompt={text.trim()} target="web" slug="link" label="Build it" knowSignedIn />}
    </>
  )
}
