'use client'
import { useRef, useState } from 'react'
import { LANGS, QUESTIONS, UI, type Lang } from '@/lib/welcome/copy'
import type { Answers } from '@/lib/welcome/plan'

/** Five questions, one at a time: tap, type or speak. Any of them, or all, can be skipped. */
export function Questions({ busy, onDone }: { busy: boolean; onDone: (answers: Answers, lang: Lang) => void }) {
  const [lang, setLang] = useState<Lang>('en')
  const [at, setAt] = useState(0)
  const [answers, setAnswers] = useState<Answers>({})
  const [recording, setRecording] = useState(false)
  const [problem, setProblem] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)

  const q = QUESTIONS[at]
  const value = answers[q.id] ?? ''
  const typed = q.options.some(o => o.id === value) ? '' : value
  const set = (v: string) => setAnswers(a => ({ ...a, [q.id]: v }))
  const go = (next: Answers) => {
    setProblem('')
    if (at === QUESTIONS.length - 1) onDone(next, lang)
    else setAt(at + 1)
  }

  const listen = async () => {
    const res = await fetch('/api/chat/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: q.text[lang] }) }).catch(() => null)
    if (!res?.ok) { setProblem(UI.noVoice[lang]); return }
    void new Audio(URL.createObjectURL(await res.blob())).play().catch(() => setProblem(UI.noVoice[lang]))
  }

  const record = async () => {
    if (recording) { recorder.current?.stop(); return }
    setProblem('')
    const stream = await navigator.mediaDevices?.getUserMedia({ audio: true }).catch(() => null)
    if (!stream) { setProblem(UI.noVoice[lang]); return }
    const chunks: Blob[] = []
    const rec = new MediaRecorder(stream)
    recorder.current = rec
    const id = q.id
    rec.ondataavailable = e => chunks.push(e.data)
    rec.onstop = async () => {
      setRecording(false)
      stream.getTracks().forEach(t => t.stop())
      const form = new FormData()
      form.append('audio', new Blob(chunks, { type: 'audio/webm' }))
      form.append('language', lang)
      const res = await fetch('/api/chat/transcribe', { method: 'POST', body: form }).catch(() => null)
      const data = await res?.json().catch(() => null)
      if (res?.ok && data?.text) setAnswers(a => ({ ...a, [id]: String(data.text).slice(0, 300) }))
      else setProblem(UI.noVoice[lang])
    }
    rec.start()
    setRecording(true)
  }

  return (
    <div dir={LANGS.find(l => l.id === lang)?.rtl ? 'rtl' : 'ltr'} lang={lang}>
      <div role="group" aria-label="Language" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {LANGS.map(l => <button key={l.id} type="button" className="sg-linkbtn" aria-pressed={lang === l.id} onClick={() => setLang(l.id)} style={{ fontWeight: lang === l.id ? 700 : 400 }}>{l.label}</button>)}
      </div>
      <p className="sg-sub2">{UI.intro[lang]}</p>
      <p className="sg-mono sg-lbl" style={{ margin: '0 0 6px' }}>{at + 1} / {QUESTIONS.length}</p>
      <h1>{q.text[lang]}</h1>
      <button type="button" className="sg-linkbtn" onClick={listen}>🔊 {UI.listen[lang]}</button>
      {q.options.length > 0 && (
        <div className="sg-tiles">
          {q.options.map(o => <button key={o.id} type="button" className="sg-tile" aria-pressed={value === o.id} onClick={() => set(o.id)}><b>{o.label[lang]}</b></button>)}
        </div>
      )}
      {q.free && (
        <>
          <input className="sg-field" aria-label={q.text[lang]} placeholder={UI.typeHere[lang]} value={typed} maxLength={300} onChange={e => set(e.target.value)} />
          <button type="button" className="sg-linkbtn" onClick={record} aria-pressed={recording} style={{ marginTop: 8 }}>{recording ? `⏹ ${UI.stop[lang]}` : `🎤 ${UI.speak[lang]}`}</button>
        </>
      )}
      {problem && <p role="alert" className="sg-hint">{problem}</p>}
      <button type="button" className="sg-btn" style={{ width: '100%', marginTop: 16 }} disabled={busy || !value} onClick={() => go(answers)}>{at === QUESTIONS.length - 1 ? UI.done[lang] : UI.next[lang]}</button>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 10 }}>
        <button type="button" className="sg-linkbtn" disabled={busy || at === 0} onClick={() => setAt(at - 1)}>{UI.back[lang]}</button>
        <button type="button" className="sg-linkbtn" disabled={busy} onClick={() => { const next = { ...answers }; delete next[q.id]; setAnswers(next); go(next) }}>{UI.skip[lang]}</button>
        <button type="button" className="sg-linkbtn" disabled={busy} onClick={() => onDone({}, lang)}>{UI.skipAll[lang]}</button>
      </div>
    </div>
  )
}
