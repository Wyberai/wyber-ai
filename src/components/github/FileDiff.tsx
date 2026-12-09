'use client';
import { useMemo, useState } from 'react';
import { lineDiff, type DiffRow } from '@/lib/github/line-diff';

const STYLE: Record<'same' | 'added' | 'removed', { mark: string; background: string }> = {
  same: { mark: ' ', background: 'transparent' },
  added: { mark: '+', background: 'rgba(34,197,94,0.16)' },
  removed: { mark: '-', background: 'rgba(239,68,68,0.16)' },
};

function Row({ row }: { row: DiffRow }) {
  if (row.kind === 'gap') return <div style={{ color: 'var(--text-muted)', padding: '0 6px' }}>… {row.count} unchanged line{row.count === 1 ? '' : 's'}</div>;
  const style = STYLE[row.kind];
  // The mark carries the meaning too, so it does not rest on colour.
  return <div style={{ background: style.background, padding: '0 6px', whiteSpace: 'pre' }}>{style.mark} {row.text}</div>;
}

/** What bringing a file in would change: from the project's copy to GitHub's. */
export function FileDiff({ mine, theirs }: { mine: string; theirs: string }) {
  const [open, setOpen] = useState(false);
  // Only worked out when asked for: a pull can list a hundred files.
  const diff = useMemo(() => (open ? lineDiff(mine, theirs) : null), [open, mine, theirs]);
  return (
    <div style={{ marginLeft: 22 }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 12, color: 'var(--accent)', fontFamily: 'inherit' }}>
        {open ? 'Hide the lines' : 'See the lines'}
      </button>
      {diff && (
        <div style={{ marginTop: 4 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{diff.added} line{diff.added === 1 ? '' : 's'} added, {diff.removed} removed, compared with your copy.</div>
          <div role="region" aria-label="Changed lines" tabIndex={0} style={{ marginTop: 4, maxHeight: 220, overflow: 'auto', fontFamily: 'var(--font-mono, monospace)', fontSize: 11, lineHeight: 1.6, color: 'var(--text-primary)', border: '1px solid var(--border)', borderRadius: 6 }}>
            <div style={{ minWidth: 'max-content' }}>{diff.rows.map((row, i) => <Row key={i} row={row} />)}</div>
          </div>
          {diff.cut && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Only the first part is shown.</div>}
        </div>
      )}
    </div>
  );
}
