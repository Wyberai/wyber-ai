'use client'
// The tables as boxes, with a line from each one to the table it points at. Pressing a box starts a request about it.
import type { MapTable } from '@/lib/app-map'

const W = 180, H = 40, GAP = 14

export function AppDiagram({ tables, onPick }: { tables: MapTable[]; onPick: (table: string) => void }) {
  const row = new Map(tables.map((t, i) => [t.table.toLowerCase(), i]))
  const mid = (i: number) => i * (H + GAP) + H / 2
  const links = tables.flatMap((t, from) => t.refs.map(r => ({ from, to: row.get(r) })).filter((l): l is { from: number; to: number } => l.to !== undefined && l.to !== from))
  if (!links.length) return null
  return (
    <svg width="100%" viewBox={`0 0 ${W + 90} ${tables.length * (H + GAP)}`} style={{ marginTop: 8, maxWidth: 340 }} role="group">
      {links.map((l, i) => {
        const bend = W + 20 + Math.min(Math.abs(l.to - l.from) * 14, 66)
        return (
          <g key={i} stroke="var(--app-accent)" fill="none" strokeWidth={1.5}>
            <path d={`M ${W} ${mid(l.from)} C ${bend} ${mid(l.from)}, ${bend} ${mid(l.to)}, ${W + 4} ${mid(l.to)}`} />
            <path d={`M ${W + 9} ${mid(l.to) - 4} L ${W + 2} ${mid(l.to)} L ${W + 9} ${mid(l.to) + 4}`} />
          </g>
        )
      })}
      {tables.map((t, i) => (
        <g key={t.table} role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => onPick(t.table)} onKeyDown={e => { if (e.key === 'Enter') onPick(t.table) }}>
          <rect x={1} y={i * (H + GAP) + 1} width={W - 2} height={H - 2} rx={8} fill="var(--app-surface)" stroke="var(--ide-border)" />
          <text x={10} y={mid(i) + 4} fontSize={12} fontWeight={600} fill="var(--ide-text2)">{t.table.length > 24 ? `${t.table.slice(0, 23)}…` : t.table}</text>
        </g>
      ))}
    </svg>
  )
}
