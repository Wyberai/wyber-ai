'use client'
// "Record a demo": captures this tab (cut to the preview where the browser can) and saves the video. Nothing is uploaded.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useEditorStore } from '@/store/editor'
import { demoFileName, demoType, MAX_DEMO_MS } from '@/lib/demo-record'

export function DemoRecorder({ frame }: { frame: RefObject<HTMLIFrameElement | null> }) {
  const [state, setState] = useState<'idle' | 'recording'>('idle')
  const [note, setNote] = useState('')
  const [able, setAble] = useState(false)
  const stop = useRef<() => void>(() => {})
  useEffect(() => { setAble(!!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== 'undefined'); return () => stop.current() }, [])
  if (!able) return null

  const start = async () => {
    setNote('')
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, preferCurrentTab: true } as DisplayMediaStreamOptions)
      const track = stream.getVideoTracks()[0]
      // Chrome can cut the picture to one element; elsewhere the whole shared screen is recorded.
      const crop = (window as unknown as { CropTarget?: { fromElement(e: Element): Promise<unknown> } }).CropTarget
      if (crop && frame.current) { try { await (track as unknown as { cropTo(t: unknown): Promise<void> }).cropTo(await crop.fromElement(frame.current)) } catch { setNote('Recording the whole screen you shared.') } }
      const type = demoType(t => MediaRecorder.isTypeSupported(t))
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      const parts: Blob[] = []
      recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
      const timer = window.setTimeout(() => stop.current(), MAX_DEMO_MS)
      recorder.onstop = () => {
        window.clearTimeout(timer); stream.getTracks().forEach(t => t.stop()); setState('idle')
        if (!parts.length) return
        const url = URL.createObjectURL(new Blob(parts, { type: recorder.mimeType }))
        const link = document.createElement('a')
        link.href = url; link.download = demoFileName(useEditorStore.getState().project?.name ?? 'app', recorder.mimeType); link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      stop.current = () => { if (recorder.state !== 'inactive') recorder.stop() }
      // The browser's own "Stop sharing" button ends it too.
      track.addEventListener('ended', () => stop.current())
      recorder.start(1000); setState('recording')
    } catch { setNote('Nothing was recorded.') }
  }

  return (
    <div style={{ position: 'absolute', right: 10, bottom: 10, zIndex: 9, display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
      {note && <span role="status" style={{ color: 'var(--ide-text3)', background: 'var(--app-surface)', padding: '2px 8px', borderRadius: 6 }}>{note}</span>}
      <button type="button" onClick={state === 'idle' ? start : () => stop.current()}
        style={{ background: 'var(--app-surface)', border: '1px solid var(--ide-border)', borderRadius: 999, color: state === 'recording' ? 'var(--ide-red)' : 'var(--ide-text2)', cursor: 'pointer', fontSize: 12, fontWeight: 600, padding: '5px 12px' }}>
        {state === 'recording' ? '■ Stop and save' : '● Record a demo'}
      </button>
    </div>
  )
}
