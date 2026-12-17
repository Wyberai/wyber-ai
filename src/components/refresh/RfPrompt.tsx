'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { pickIdeaKind } from '@/lib/signal/guide'
import { FREE_CREDITS, projectTypeFor, saveCtx, stashPending } from '@/lib/signal/handoff'
import { startPath } from '@/components/signal/goStart'
import { HERO } from '@/content/refresh/home'
import { ArrowChip } from './Arrow'

const IDEAS = ['Track who has not paid me', 'A booking page for my salon', 'Replace my Calendly', 'Inventory for a small shop']

/** The same hand-off as the live homepage prompt (the idea carries through sign-up to the first build), in the new field. */
export function RfPrompt({ onIdea, placeholder }: { onIdea?: (v: string) => void; placeholder?: string } = {}) {
  const router = useRouter()
  const [v, setV] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // the hero's Build Theatre builds what is being typed, once the visitor pauses
  useEffect(() => { if (v.trim().length < 8) { if (v === '') onIdea?.(''); return } const t = setTimeout(() => onIdea?.(v), 700); return () => clearTimeout(t) }, [v, onIdea])
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const idea = v.trim()
    if (idea.length < 8) { setNote('Tell us a little more, in your own words.'); return }
    setNote(''); setBusy(true)
    const kind = pickIdeaKind(idea)
    saveCtx({ src: 'quick', title: idea.slice(0, 70), kindLabel: kind, chips: [], answers: [], idea, cost: FREE_CREDITS })
    stashPending(idea, projectTypeFor(kind), '')
    router.push(await startPath())
  }
  return (
    <div>
    <div className="rf-prompt">
      <form onSubmit={submit} noValidate>
        <label className="rf-lbl" htmlFor="rf-idea">{HERO.label}</label>
        <textarea id="rf-idea" value={v} onChange={e => setV(e.target.value)} placeholder={placeholder ?? HERO.placeholder} rows={2}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit() }} />
        <div className="rf-row">
          <div className="rf-chips" role="group" aria-label="Example ideas">
            {IDEAS.map(i => <button key={i} type="button" onClick={() => { setV(i); onIdea?.(i) }}>{i}</button>)}
          </div>
          <button className="rf-btn" type="submit" disabled={busy}>{busy ? 'One moment…' : <>Start free <ArrowChip /></>}</button>
        </div>
      </form>
    </div>
      <p className="rf-note" role="status">{note}</p>
    </div>
  )
}
