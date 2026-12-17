// Reading a report someone downloaded. Handles what real exports do: a byte-order mark, quoted values with commas inside, comment lines
// above the table (Google Analytics starts its files with "# ..." lines), several tables in one file separated by a blank line, and
// commas, semicolons or tabs as the separator. Nothing here keeps the file: it is read once, in memory.

export interface Table { title: string; header: string[]; rows: string[][] }

export const MAX_BYTES = 1_500_000
const MAX_ROWS = 5000

function splitLine(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++ } else quoted = false } else cur += ch }
    else if (ch === '"') quoted = true
    else if (ch === sep) { out.push(cur.trim()); cur = '' }
    else cur += ch
  }
  out.push(cur.trim())
  return out
}

function separatorOf(lines: string[]): string {
  const sample = lines.filter(l => l.trim() && !l.startsWith('#')).slice(0, 5).join('\n')
  const count = (s: string) => (sample.match(new RegExp(s === '\t' ? '\\t' : `\\${s}`, 'g')) ?? []).length
  const best = [',', ';', '\t'].map(s => [s, count(s)] as const).sort((a, b) => b[1] - a[1])[0]
  return best[1] > 0 ? best[0] : ','
}

export function parseTables(text: string): Table[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const sep = separatorOf(lines)
  const tables: Table[] = []
  let title = '', block: string[] = [], comments: string[] = []
  const flush = () => {
    if (block.length >= 2) {
      const header = splitLine(block[0], sep)
      const rows = block.slice(1, MAX_ROWS + 1).map(l => splitLine(l, sep)).filter(r => r.some(c => c !== ''))
      if (header.length >= 2 && rows.length) tables.push({ title: title || comments.find(c => c.length > 3) || '', header, rows })
    }
    block = []
  }
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (line.startsWith('#')) { flush(); const c = line.replace(/^#+\s*/, '').replace(/-{3,}/g, '').trim(); if (c) { comments.push(c); if (!/^(account|property|start date|end date|currency|date range)/i.test(c)) title = c } continue }
    if (!line.trim()) { flush(); continue }
    block.push(line)
  }
  flush()
  return tables
}

/** A number as people write it: 1,234 or 3.2% or 12 K are all fine; anything else is not a number. */
export function toNumber(v: string | undefined): number | null {
  if (v == null) return null
  const t = v.replace(/[%,\s]/g, '').replace(/^[₹$€£]/, '')
  if (!/^-?\d+(\.\d+)?[kKmM]?$/.test(t)) return null
  const n = parseFloat(t)
  return /[kK]$/.test(t) ? n * 1e3 : /[mM]$/.test(t) ? n * 1e6 : n
}

/** "1m 23s", "00:01:23" or plain seconds, as seconds. */
export function toSeconds(v: string | undefined): number | null {
  if (!v) return null
  const m = /^(?:(\d+)h\s*)?(?:(\d+)m\s*)?(?:(\d+(?:\.\d+)?)s)?$/i.exec(v.trim())
  if (m && (m[1] || m[2] || m[3])) return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)
  const c = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(v.trim())
  if (c) return c[3] != null ? Number(c[1]) * 3600 + Number(c[2]) * 60 + Number(c[3]) : Number(c[1]) * 60 + Number(c[2])
  return toNumber(v)
}
