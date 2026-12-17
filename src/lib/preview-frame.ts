// Pure layout helpers for the website preview: where the Select popover sits,
// how wide the preview frame is, and whether a site has a dark mode to flip.
// No React, no DOM, so they are tested directly.

export interface Box { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }

export type PopoverPlacement = 'below' | 'above' | 'right' | 'left' | 'overlay'

/**
 * Place a popover next to a selected element, inside a container that is
 * `box.w` by `box.h`. `anchor` is the element's rectangle in the container's
 * own coordinates. Tries below, then above (flip), then beside; if the
 * element fills the view it docks to the bottom edge so it is never off screen.
 */
export function placePopover(anchor: Box, pop: Size, box: Size, gap = 10, margin = 8): { left: number; top: number; placement: PopoverPlacement } {
  const maxLeft = Math.max(margin, box.w - pop.w - margin)
  const maxTop = Math.max(margin, box.h - pop.h - margin)
  const clampX = (x: number) => Math.min(maxLeft, Math.max(margin, x))
  const clampY = (y: number) => Math.min(maxTop, Math.max(margin, y))

  const below = anchor.y + anchor.h + gap
  if (below + pop.h <= box.h - margin) return { left: clampX(anchor.x), top: below, placement: 'below' }

  const above = anchor.y - gap - pop.h
  if (above >= margin) return { left: clampX(anchor.x), top: above, placement: 'above' }

  const right = anchor.x + anchor.w + gap
  if (right + pop.w <= box.w - margin) return { left: right, top: clampY(anchor.y), placement: 'right' }

  const left = anchor.x - gap - pop.w
  if (left >= margin) return { left, top: clampY(anchor.y), placement: 'left' }

  return { left: clampX(anchor.x + anchor.w / 2 - pop.w / 2), top: maxTop, placement: 'overlay' }
}

/** True when any part of the anchor is inside the container (so a scrolled-away element hides its popover). */
export function anchorVisible(anchor: Box, box: Size): boolean {
  return anchor.x + anchor.w > 0 && anchor.y + anchor.h > 0 && anchor.x < box.w && anchor.y < box.h
}

export const MIN_FRAME_WIDTH = 320
export const TABLET_WIDTH = 768
export const MOBILE_SNAP = 390

/** Keep a dragged width inside what is usable; a width that fills the area means "full width" (null). */
export function clampFrameWidth(w: number, available: number): number | null {
  if (!Number.isFinite(w)) return null
  const max = Math.max(MIN_FRAME_WIDTH, Math.floor(available))
  const r = Math.round(w)
  if (r >= max - 6) return null
  return Math.max(MIN_FRAME_WIDTH, r)
}

/** Name of the preset a width matches, for the toggle highlight. */
export function frameKind(frameWidth: number | null): 'desktop' | 'tablet' | 'custom' {
  if (frameWidth === null) return 'desktop'
  return frameWidth === TABLET_WIDTH ? 'tablet' : 'custom'
}

/** "768 px" while a width is set; the real measured width when the frame is full. */
export function widthReadout(frameWidth: number | null, measuredFull: number): string {
  const full = Math.round(measuredFull)
  const w = frameWidth === null ? full : full > 0 ? Math.min(frameWidth, full) : frameWidth
  return `${w} px`
}

type FileVal = { content?: string } | string

const text = (v: FileVal) => (typeof v === 'string' ? v : (v?.content ?? ''))

const blockBody = (css: string, sel: RegExp): string | null => {
  const m = sel.exec(css)
  if (!m) return null
  const end = css.indexOf('}', m.index + m[0].length)
  return end === -1 ? null : css.slice(m.index + m[0].length, end).replace(/\s+/g, '')
}

/**
 * Does this project define a dark mode as well as a light one? True when its
 * source has a `.dark` block whose values differ from :root, a `dark:` utility,
 * a dark `data-theme`, or a `prefers-color-scheme: dark` rule. The theme
 * writer mirrors :root into an identical .dark block on every project; that
 * alone is not a second look, so it does not count. Sites with one look are
 * left alone and the toggle never shows for something it cannot change.
 */
export function siteHasDarkMode(files: Record<string, FileVal>): boolean {
  const signal = /prefers-color-scheme:\s*dark|\[data-theme=["']?dark|["'\s`]dark:[a-z!\[]/
  for (const [path, v] of Object.entries(files)) {
    if (!/\.(css|tsx|jsx|ts|js|html)$/.test(path)) continue
    if (/(^|\/)(node_modules|dist)\//.test(path)) continue
    const src = text(v)
    if (signal.test(src)) return true
    if (path.endsWith('.css')) {
      const dark = blockBody(src, /(^|[\s}])\.dark\s*\{/)
      if (dark === null) continue
      const root = blockBody(src, /:root\s*\{/)
      if (root === null || root !== dark) return true
    }
  }
  return false
}

/**
 * A rebuilt preview is a brand new page, and a new page starts with Select off. The preview's heartbeat says whether Select is on, so the
 * panel can answer "it should be on but the page says it is not" by sending "on" again. Sending it again is harmless: the page ignores a repeat.
 * Pages built before the heartbeat carried this flag send none, so they get the message every beat, which is also harmless.
 */
export function needsEditModeResend(editMode: boolean, beat: { selecting?: unknown } | null | undefined): boolean {
  return editMode && beat?.selecting !== true
}
