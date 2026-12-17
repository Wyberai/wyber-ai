// Turning command output into lines of coloured text for the terminal: ANSI colours, \r progress lines, and a cap on how much is kept.

export interface Span { text: string; color?: string; bold?: boolean }
/** `open` marks a line still being written (no newline yet); `raw` is its uncoloured text so the next chunk can carry on from it. */
export interface Line { stream: 'stdout' | 'stderr' | 'info'; spans: Span[]; open?: boolean; raw?: string }

const COLORS: Record<number, string> = { 30: '#6b7280', 31: '#f87171', 32: '#4ade80', 33: '#fbbf24', 34: '#60a5fa', 35: '#c084fc', 36: '#22d3ee', 37: '#e5e7eb', 90: '#9ca3af', 91: '#fca5a5', 92: '#86efac', 93: '#fde68a', 94: '#93c5fd', 95: '#d8b4fe', 96: '#67e8f9', 97: '#ffffff' }
// eslint-disable-next-line no-control-regex
const CSI = /\u001b\[([0-9;?]*)([A-Za-z])/g
// eslint-disable-next-line no-control-regex
const OTHER_ESC = /\u001b[\]()][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[=>]/g

/** One line of text with ANSI colour codes as spans. Every other escape sequence is dropped, never shown as junk. */
export function toSpans(text: string): Span[] {
  const clean = text.replace(OTHER_ESC, '')
  const spans: Span[] = []
  let color: string | undefined, bold = false, last = 0
  const push = (t: string) => {
    if (!t) return
    const prev = spans[spans.length - 1]
    if (prev && prev.color === color && !!prev.bold === bold) prev.text += t
    else spans.push({ text: t, ...(color ? { color } : {}), ...(bold ? { bold } : {}) })
  }
  for (const m of clean.matchAll(CSI)) {
    push(clean.slice(last, m.index))
    last = (m.index ?? 0) + m[0].length
    if (m[2] !== 'm') continue
    for (const code of (m[1] || '0').split(';').map(Number)) {
      if (code === 0) { color = undefined; bold = false }
      else if (code === 1) bold = true
      else if (code === 22) bold = false
      else if (code === 39) color = undefined
      else if (COLORS[code]) color = COLORS[code]
    }
  }
  push(clean.slice(last))
  return spans
}

export const MAX_LINES = 2000

/** Adds a chunk of output to the lines so far. `\n` starts a new line; `\r` returns to the start of the line, so progress bars show their latest state. */
export function appendOutput(lines: Line[], stream: 'stdout' | 'stderr', chunk: string, max = MAX_LINES): Line[] {
  const out = lines.slice()
  let cur = ''
  const last = out[out.length - 1]
  if (last?.open) {
    out.pop()
    if (last.stream === stream) cur = last.raw ?? ''
    else out.push({ stream: last.stream, spans: toSpans(last.raw ?? '') })
  }
  for (let i = 0; i < chunk.length; i++) {
    const c = chunk[i]
    if (c === '\n') { out.push({ stream, spans: toSpans(cur) }); cur = '' }
    else if (c === '\r') { if (chunk[i + 1] !== '\n') cur = '' }
    else cur += c
  }
  if (cur) out.push({ stream, spans: toSpans(cur), open: true, raw: cur })
  return out.length > max ? out.slice(out.length - max) : out
}

/** A line of our own (not command output), added after whatever is there. A line still being written is finished first. */
export function addInfo(lines: Line[], text: string): Line[] {
  const done: Line[] = lines.map((l): Line => (l.open ? { stream: l.stream, spans: l.spans } : l))
  const infoLine: Line = { stream: 'info', spans: [{ text }] }
  return [...done, infoLine].slice(-MAX_LINES)
}
