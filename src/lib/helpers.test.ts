import { describe, expect, it } from 'vitest'
import { helperReports, said } from './helpers'

describe('helpers side by side', () => {
  it('never calls a database it could not see clean', () => {
    expect(said(true, { reachable: false, findings: [] })).toContain('Not checked')
    expect(said(true, { reachable: true, findings: [] })).toBe('No serious problems found.')
  })
  it('reports each in plain words, and one failing does not stop the rest', async () => {
    const out: Record<string, string> = {}
    await helperReports([
      { name: 'a', call: async () => new Response(JSON.stringify({ missing: ['a price list'] })) },
      { name: 'b', call: async () => { throw new Error('offline') } },
      { name: 'c', call: async () => new Response(JSON.stringify({ findings: [{ severity: 'critical' }, { severity: 'low' }] })) },
    ], (n, w) => { out[n] = w })
    expect(out).toEqual({ a: 'Not done yet: a price list', b: 'Could not reach the server.', c: '1 serious problem. Open the Security panel.' })
  })
})
