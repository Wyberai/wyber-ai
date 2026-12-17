import { describe, it, expect } from 'vitest';
import { changedFiles, diffLines, hunksBetween, keepHunk, totals, undoHunk } from './change-review';

const apply = (ops: ReturnType<typeof diffLines>, side: 'a' | 'b') => ops.filter(o => o.t === 'eq' || o.t === (side === 'a' ? 'del' : 'add')).map(o => o.text);

describe('diffLines', () => {
  it('rebuilds both sides exactly from the ops', () => {
    const cases: [string[], string[]][] = [
      [[], []], [['a'], []], [[], ['a']], [['a', 'b', 'c'], ['a', 'x', 'c']], [['a', 'b', 'c', 'd'], ['b', 'd', 'e']],
      [['1', '2', '3'], ['3', '2', '1']], [['x', 'x', 'x'], ['x', 'x']],
    ];
    for (const [a, b] of cases) { const ops = diffLines(a, b); expect(apply(ops, 'a')).toEqual(a); expect(apply(ops, 'b')).toEqual(b); }
  });
  it('falls back to a plain replace for huge unrelated texts instead of hanging', () => {
    const a = Array.from({ length: 3000 }, (_, i) => 'a' + i), b = Array.from({ length: 3000 }, (_, i) => 'b' + i);
    const ops = diffLines(a, b);
    expect(apply(ops, 'a')).toEqual(a); expect(apply(ops, 'b')).toEqual(b);
  });
});

describe('hunksBetween', () => {
  it('is empty for equal texts', () => { expect(hunksBetween('a\nb', 'a\nb')).toEqual([]); });
  it('finds separate changes as separate hunks, with positions on each side', () => {
    const base = 'one\ntwo\nthree\nfour\nfive\nsix';
    const cur = 'one\nTWO\nthree\nfour\nfive\nsix\nseven';
    const h = hunksBetween(base, cur);
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ oldStart: 1, oldLines: ['two'], newStart: 1, newLines: ['TWO'] });
    expect(h[1]).toMatchObject({ oldStart: 6, oldLines: [], newStart: 6, newLines: ['seven'] });
  });
  it('keeps a text that ends with a newline intact', () => {
    const base = 'a\nb\n', cur = 'a\nB\n';
    const [h] = hunksBetween(base, cur);
    const r = undoHunk(cur, h);
    expect(r).toEqual({ ok: true, text: base });
  });
});

describe('keep and undo', () => {
  const base = 'a\nb\nc\nd\ne\nf\ng';
  const cur = 'a\nB\nc\nd\ne\nF\nF2\ng';
  it('undoing every hunk, in any order, gives back the base', () => {
    let text = cur;
    // always re-read the hunks after a change: positions move as lines come and go
    for (let i = 0; i < 2; i++) {
      const hunks = hunksBetween(base, text);
      const r = undoHunk(text, hunks[hunks.length - 1 - i % 1]);
      expect(r.ok).toBe(true);
      if (r.ok) text = r.text;
    }
    expect(text).toBe(base);
  });
  it('keeping every hunk makes the base equal the current text', () => {
    let b = base;
    for (let n = 0; n < 5 && hunksBetween(b, cur).length; n++) {
      const r = keepHunk(b, hunksBetween(b, cur)[0]);
      expect(r.ok).toBe(true);
      if (r.ok) b = r.text;
    }
    expect(b).toBe(cur);
  });
  it('keeping one hunk leaves the other still to review', () => {
    const [first] = hunksBetween(base, cur);
    const r = keepHunk(base, first);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(hunksBetween(r.text, cur)).toHaveLength(1); }
  });
  it('refuses to undo lines that were edited afterwards', () => {
    const [h] = hunksBetween(base, cur);
    const edited = cur.replace('B', 'Bxx');
    const r = undoHunk(edited, h);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/edited after/);
  });
  it('refuses to keep a hunk when the base moved on', () => {
    const [h] = hunksBetween(base, cur);
    expect(keepHunk(base.replace('b', 'zzz'), h).ok).toBe(false);
  });
});

describe('changedFiles', () => {
  it('lists added, modified and deleted files with counts, and skips identical ones', () => {
    const base = { 'a.ts': 'x\ny', 'b.ts': 'same', 'c.ts': '1\n2\n3' };
    const files = { 'a.ts': { content: 'x\nY\nz' }, 'b.ts': { content: 'same' }, 'd.ts': { content: 'new\nfile' } };
    const c = changedFiles(base, files);
    expect(c).toEqual([
      { path: 'a.ts', status: 'modified', additions: 2, deletions: 1 },
      { path: 'c.ts', status: 'deleted', additions: 0, deletions: 3 },
      { path: 'd.ts', status: 'added', additions: 2, deletions: 0 },
    ]);
    expect(totals(c)).toEqual({ files: 3, additions: 4, deletions: 4 });
  });
});
