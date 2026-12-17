import type { CSSProperties } from 'react'
import { WALL_ITEMS, WALL_COPY } from '@/content/refresh/home'
import { ArrowChip } from './Arrow'


/**
 * Four real WyberAi builds, running in the page, carried across a pinned horizontal scroll. Each is a snapshot of a published
 * app in a sandboxed iframe (the same sandbox flags the published page uses). Scroll-driven: the track slides sideways while
 * each device turns to face you as it arrives. Without scroll-driven animation it is an ordinary swipeable row.
 */
export function DeviceWall() {
  return (
    <section className="rf-wall" aria-labelledby="rf-wall-h">
      <div className="rf-wall-stick">
        <header className="rf-wall-h rf-wrap">
          <div><p className="rf-eyebrow">{WALL_COPY.eyebrow}</p><h2 id="rf-wall-h" className="rf-sec-h">{WALL_COPY.h}</h2></div>
          <p className="rf-wall-note">{WALL_COPY.note}</p>
        </header>
        <div className="rf-track" role="list">
          {WALL_ITEMS.map((it, i) => (
            <figure key={it.id} role="listitem" className={`rf-dev${it.phone ? ' is-phone' : ''}`} style={{ '--f': i / (WALL_ITEMS.length - 1) } as CSSProperties}>
              <div className="rf-devbox">
                <div className="rf-devbar"><i /><i /><i /><span>{it.host}</span></div>
                <div className="rf-devscreen" style={{ backgroundImage: `url(${it.poster})` }}><iframe title={`${it.name}, ${it.kind}`} src={it.src} loading="lazy" tabIndex={-1} sandbox="allow-scripts allow-forms" /></div>
              </div>
              <figcaption><b>{it.name}</b><em>{it.kind}</em><span>{it.line}</span>{it.live && <a href={it.live} target="_blank" rel="noreferrer">Open live <ArrowChip dir="diag" /></a>}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
