// Found on the live site (8 Dec): the client list read failed and was shown as an empty list.
import { describe, expect, it } from 'vitest'
import { visibleClients } from './access'
import { CLIENT_LIST_SELECT } from './shape'

const db = (answer: (columns: string) => { data: unknown; error: { message: string } | null }) => ({
  from: (table: string) => ({
    select: (columns: string) => {
      const result = table === 'clients' ? answer(columns) : { data: [], error: null }
      const chain = { eq: () => chain, in: () => chain, then: (done: (v: unknown) => unknown) => Promise.resolve(result).then(done) }
      return chain
    },
  }),
})
const row = { id: 'c1', owner_id: 'me', org_id: null, created_at: '2026-12-08', name: 'Bakery' }

describe('the client list', () => {
  it('still shows clients when only the preview columns are missing from the database', async () => {
    const out = await visibleClients(db(c => (c.includes('preview_token') ? { data: null, error: { message: 'column client_deliverables_1.preview_token does not exist' } } : { data: [row], error: null })), 'me', CLIENT_LIST_SELECT)
    expect(out.map(c => c.name)).toEqual(['Bakery'])
  })
  it('fails out loud for anything else, never as an empty list', async () => {
    await expect(visibleClients(db(() => ({ data: null, error: { message: 'relation "client_quotes" does not exist' } })), 'me', CLIENT_LIST_SELECT)).rejects.toThrow(/client_quotes/)
  })
})
