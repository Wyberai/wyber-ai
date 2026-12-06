'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * The real builds, running in the page. Each one is a snapshot of a published WyberAi app (public/signal/live/*.html,
 * extracted from its public page), shown in a sandboxed iframe with the same sandbox flags the published page uses,
 * so it is the product, not a picture of it. The app is laid out at a fixed desktop width and scaled to fit, so the
 * type stays legible and the layout is the one a desktop visitor would get.
 *
 * Scrolling over an embedded page would normally trap the visitor's scroll, so the frame ignores the pointer until
 * it is clicked, and lets go again when the pointer leaves.
 */

const APPS = [
  { id: 'marrow', tab: 'Marrow', kind: 'Website', src: '/signal/live/marrow.html', host: 'wyberai.com/app/marrow-furniture-studio', live: 'https://wyberai.com/app/marrow-furniture-studio', label: 'Marrow, a made-to-order furniture studio website built on WyberAi' },
  { id: 'moorline', tab: 'Moorline', kind: 'Replaces Pipedrive', src: '/signal/live/moorline.html', host: 'wyberai.com/app/pipedrive-replacement', live: 'https://wyberai.com/app/pipedrive-replacement', label: 'Moorline, a sales CRM built on WyberAi as a replacement for a rented one' },
  { id: 'dispatch', tab: 'Dispatch Desk', kind: 'SaaS', src: '/signal/live/dispatch.html', host: 'wyberai.com/app/dispatch-desk', live: 'https://wyberai.com/app/dispatch-desk', label: 'Dispatch Desk, a dispatch SaaS for local courier companies built on WyberAi' },
  { id: 'tally', tab: 'Tally Desk', kind: 'Web app', src: '/signal/live/tally.html', host: 'wyberai.com/app/freelancer-cash-cockpit', live: 'https://wyberai.com/app/freelancer-cash-cockpit', label: 'Tally Desk, a money cockpit for freelancers built on WyberAi' },
  { id: 'wayfarer', tab: 'Wayfarer', kind: 'Mobile app', phone: true, src: '/signal/live/wayfarer.html', host: 'wyberai.com/app/wayfarer-group-trip-companion', live: 'https://wyberai.com/app/wayfarer-group-trip-companion', label: 'Wayfarer, a group trip companion phone app built on WyberAi, running in the browser' },
] as const

const DESKTOP = { w: 1200, h: 740 } // the size a desktop visitor's layout is drawn at, then scaled to fit
const PHONE_H = 640 // narrow screens get the app's own phone layout at full size instead of a tiny desktop one

export function LiveFrame() {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [size, setSize] = useState<{ w: number; h: number }>(DESKTOP)
  const [current, setCurrent] = useState<(typeof APPS)[number]['id']>('marrow')
  const [seen, setSeen] = useState<string[]>(['marrow'])
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    const el = box.current; if (!el) return
    const fit = () => {
      const cw = el.clientWidth
      if (cw < 720) { setSize({ w: cw, h: PHONE_H }); setScale(1) } else { setSize(DESKTOP); setScale(Math.min(1, cw / DESKTOP.w)) }
    }
    fit()
    const ro = new ResizeObserver(fit); ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pick = useCallback((id: (typeof APPS)[number]['id']) => { setCurrent(id); setSeen(s => s.includes(id) ? s : [...s, id]); setArmed(false) }, [])
  const app = APPS.find(a => a.id === current)!

  return (
    <div className="hn-live">
      <div className="hn-live-bar">
        <div role="tablist" aria-label="Real builds" className="hn-live-tabs">
          {APPS.map(a => (
            <button key={a.id} role="tab" id={`hn-tab-${a.id}`} aria-selected={current === a.id} aria-controls={`hn-pane-${a.id}`} onClick={() => pick(a.id)}>
              {a.tab}<span>{a.kind}</span>
            </button>
          ))}
        </div>
        <span className="hn-live-url" aria-hidden="true">{app.host}</span>
        <a className="hn-live-open" href={app.live} target="_blank" rel="noreferrer">Open live <span aria-hidden="true">↗</span></a>
      </div>

      <div ref={box} className="hn-live-stage" style={{ height: size.h * scale }} onMouseLeave={() => setArmed(false)}>
        {APPS.map(a => seen.includes(a.id) && (
          <div key={a.id} role="tabpanel" id={`hn-pane-${a.id}`} aria-labelledby={`hn-tab-${a.id}`} hidden={current !== a.id} className={`hn-live-pane${'phone' in a ? ' is-phone' : ''}`}>
            <iframe
              title={a.label}
              src={a.src}
              loading="lazy"
              sandbox="allow-scripts allow-forms allow-popups allow-modals"
              style={{ width: 'phone' in a ? Math.min(size.w, 390) : size.w, height: size.h, transform: `scale(${scale})`, pointerEvents: armed ? 'auto' : 'none' }}
            />
          </div>
        ))}
        {!armed && (
          <button type="button" className="hn-live-hint" onClick={() => setArmed(true)}>
            <span>Click to scroll and try it</span>
          </button>
        )}
      </div>
    </div>
  )
}
