'use client'
// A picture or video for one post: pick the model, length and sound, say what it should show, start from your own photo,
// or use your own tool. The price is on screen before anything is made.
import { useState } from 'react'
import type { PriceList } from '@/lib/social/media'
import type { Card } from '@/lib/social/studio'
import { credits, field, main, note, row, small } from './social-ui'

export interface Options { models: PriceList; own: { id: string; name: string; kind: 'api' | 'mcp'; models: string[] }[] }

export function SocialMediaMaker({ card, options, busy, run }: { card: Card; options: Options; busy: boolean; run: (body: Record<string, unknown>) => void }) {
  const [kind, setKind] = useState<'picture' | 'video'>('picture')
  const [model, setModel] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [sound, setSound] = useState(false)
  const [own, setOwn] = useState('')
  const [tool, setTool] = useState('')
  const [instruction, setInstruction] = useState('')
  const [problem, setProblem] = useState('')

  const mine = options.own.find(o => o.id === own)
  const offered = options.models.filter(m => m.kind === kind && (!card.photo || m.photo))
  const fallback = offered.find(m => m.id === (kind === 'picture' ? 'good' : 'kling')) ?? offered[0]
  const chosen = offered.find(m => m.id === model) ?? fallback
  const length = chosen?.lengths.includes(seconds) ? seconds : chosen?.lengths[0] ?? 0
  const price = chosen?.credits[`${length}:${sound && kind === 'video' ? 1 : 0}`]

  const photo = (file: File | undefined) => {
    if (!file) return
    setProblem('')
    if (file.size > 3_000_000) { setProblem('Use a photo under 3 MB.'); return }
    const reader = new FileReader()
    reader.onload = () => run({ action: 'photo', photo: String(reader.result) })
    reader.readAsDataURL(file)
  }
  const make = () => {
    if (mine) { run({ action: kind, own: mine.id, model: tool || mine.models[0], instruction }); return }
    if (!chosen) return
    if (kind === 'video' && !window.confirm(`Make a ${length} second video for ${credits(price!)}?`)) return
    run({ action: kind, model: chosen.id, seconds: length, sound, instruction })
  }

  if (!options.models.length && !options.own.length) return <div style={{ ...note, marginTop: 8 }}>Pictures and videos are not switched on yet.</div>
  const select = { ...small, background: 'var(--ide-bg, #0d0d14)' }
  return (
    <div style={{ borderTop: '1px solid var(--ide-border)', marginTop: 8, paddingTop: 2 }}>
      <div style={row}>
        {(['picture', 'video'] as const).map(k => <button key={k} type="button" aria-pressed={kind === k} style={{ ...small, borderColor: kind === k ? 'var(--app-accent)' : 'var(--ide-border)' }} onClick={() => { setKind(k); setModel('') }}>{k === 'picture' ? 'Picture' : 'Video'}</button>)}
        {options.own.length > 0 && (
          <select aria-label="Whose tool makes it" value={own} onChange={e => { setOwn(e.target.value); setTool('') }} style={select}>
            <option value="">WyberAi makes it</option>
            {options.own.filter(o => o.kind === 'mcp' || kind === 'video').map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
      </div>
      <input value={instruction} onChange={e => setInstruction(e.target.value)} maxLength={600} aria-label="What it should show" placeholder={kind === 'picture' ? 'What should it show? e.g. wooden table' : 'What should happen? e.g. slow close-up'} style={{ ...field, marginTop: 8 }} />
      {mine ? (
        <div style={row}>
          <select aria-label={mine.kind === 'api' ? 'Model' : 'Tool'} value={tool || mine.models[0]} onChange={e => setTool(e.target.value)} style={select}>{mine.models.map(m => <option key={m}>{m}</option>)}</select>
          <button type="button" style={main} disabled={busy} onClick={make}>{busy ? 'Working…' : `Make it with ${mine.name}`}</button>
          <span style={note}>Your provider bills you. No credits.</span>
        </div>
      ) : chosen && (
        <div style={row}>
          <select aria-label="Quality" value={chosen.id} onChange={e => setModel(e.target.value)} style={select}>{offered.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
          {chosen.lengths.length > 0 && <select aria-label="Length" value={length} onChange={e => setSeconds(Number(e.target.value))} style={select}>{chosen.lengths.map(s => <option key={s} value={s}>{s} seconds</option>)}</select>}
          {kind === 'video' && <label style={{ ...note, display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={sound} onChange={e => setSound(e.target.checked)} /> Sound</label>}
          <button type="button" style={main} disabled={busy} onClick={make}>{busy ? 'Working…' : `Make it · ${credits(price!)}`}</button>
        </div>
      )}
      {!mine && (
        <div style={row}>
          {card.photo ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={card.photo} alt="Your photo" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6 }} />
              <span style={note}>Made from your photo.</span>
              <button type="button" style={small} disabled={busy} onClick={() => run({ action: 'removePhoto' })}>Take the photo off</button>
            </>
          ) : (
            <label style={{ ...small, display: 'inline-block' }}>Start from my own photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => photo(e.target.files?.[0])} style={{ display: 'none' }} /></label>
          )}
        </div>
      )}
      {problem && <div role="alert" style={{ ...note, color: 'var(--app-bad)' }}>{problem}</div>}
    </div>
  )
}
