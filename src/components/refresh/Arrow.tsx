import type { CSSProperties } from 'react'

/**
 * The arrow used on every button and link of the refreshed site. It sits in a small round chip; on hover the arrow leaves in the
 * direction it points and a second one arrives from behind, so the control feels like it moves you on. `diag` is for links that
 * leave the page (opens something live), `right` for links that go forward inside the site.
 * The chip takes its colour from the accent token and its arrow colour from contrast-color(), so any skin stays legible.
 */
const PATH = { right: 'M3.5 8h9M8.6 4l4 4-4 4', diag: 'M5 11l6-6M6.4 5H11v4.6' } as const
const OUT = { right: ['150%', '0'], diag: ['150%', '-150%'] } as const

export function ArrowChip({ dir = 'right' }: { dir?: 'right' | 'diag' }) {
  const svg = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={PATH[dir]} /></svg>
  return (
    <span className="rf-arr" aria-hidden="true" style={{ '--ax': OUT[dir][0], '--ay': OUT[dir][1] } as CSSProperties}>
      <span>{svg}</span><span>{svg}</span>
    </span>
  )
}
