import { describe, it, expect } from 'vitest';
import { ago, headline, kindOf, openCount, toProblems, type ProblemRow } from './app-problems';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * 3_600_000).toISOString();
const row = (id: string, hoursAgo: number, payload: ProblemRow['payload'], read = false): ProblemRow => ({ id, created_at: iso(hoursAgo), read, payload });

describe('toProblems', () => {
  it('keeps the last 7 days, newest activity first, and tells the kinds apart', () => {
    const rows = [
      row('old', 24 * 9, { message: 'x', fingerprint: 'abc' }),
      row('a', 5, { message: 'TypeError', fingerprint: 'abc', count: 3, lastSeen: iso(1) }),
      row('b', 30, { message: 'down', fingerprint: 'app-down' }),
      row('c', 2, { message: 'back', fingerprint: 'app-back' }),
    ];
    const p = toProblems(rows, NOW);
    expect(p.map(x => x.id)).toEqual(['a', 'c', 'b']);
    expect(p.map(x => x.kind)).toEqual(['script', 'recovered', 'down']);
    expect(p[0].count).toBe(3);
  });
  it('treats a downtime alert with resolvedAt as resolved, and only that kind', () => {
    const [d] = toProblems([row('d', 3, { fingerprint: 'app-down', resolvedAt: iso(1) })], NOW);
    expect(d.resolved).toBe(true);
    const [s] = toProblems([row('s', 3, { fingerprint: 'zzz', resolvedAt: iso(1) })], NOW);
    expect(s.resolved).toBe(false);
  });
  it('only links https live addresses', () => {
    const [a, b] = toProblems([row('1', 1, { liveUrl: 'https://wyberai.com/app/x' }), row('2', 2, { liveUrl: 'javascript:alert(1)' })], NOW);
    expect(a.liveUrl).toBe('https://wyberai.com/app/x');
    expect(b.liveUrl).toBe('');
  });
  it('survives rows with missing fields', () => {
    expect(() => toProblems([{ id: 'x', created_at: iso(1), payload: undefined as never }], NOW)).not.toThrow();
  });
});

describe('open count and wording', () => {
  it('counts unread errors and unrecovered downtime, not recoveries or read ones', () => {
    const p = toProblems([
      row('1', 1, { fingerprint: 'abc' }), row('2', 1, { fingerprint: 'abc' }, true),
      row('3', 1, { fingerprint: 'app-down' }), row('4', 1, { fingerprint: 'app-down', resolvedAt: iso(0.5) }),
      row('5', 1, { fingerprint: 'app-back' }),
    ], NOW);
    expect(openCount(p)).toBe(2);
  });
  it('says what happened', () => {
    const [d, r, s, s2] = toProblems([
      row('a', 1, { fingerprint: 'app-down' }), row('b', 2, { fingerprint: 'app-back' }), row('c', 3, { fingerprint: 'x' }), row('d', 4, { fingerprint: 'y', count: 4 }),
    ], NOW);
    expect(headline(d)).toBe('Your app is not answering');
    expect(headline(r)).toBe('Your app is answering again');
    expect(headline(s)).toBe('Visitors hit an error');
    expect(headline(s2)).toBe('Visitors hit an error 4 times');
  });
  it('names kinds and ages', () => {
    expect(kindOf('app-down')).toBe('down'); expect(kindOf(undefined)).toBe('script');
    expect(ago(iso(0.5), NOW)).toBe('30m ago'); expect(ago(iso(5), NOW)).toBe('5h ago'); expect(ago(iso(72), NOW)).toBe('3d ago');
  });
});
