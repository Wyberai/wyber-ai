import { describe, it, expect, vi } from 'vitest'

const opened: string[] = []
vi.mock('pg', () => ({
  Client: class {},
  Pool: class {
    constructor(c: { password: string }) { opened.push(c.password) }
    on() {}
    async connect() { return { query: async () => ({ rows: [] }), release: () => {} } }
  },
}))

import { getPostgresConnection } from './postgres'

describe('database connection pools', () => {
  it('are reused only by a caller with the same password', async () => {
    const server = { host: '10.0.0.1', port: 5432, database: 'app', user: 'postgres' }
    await getPostgresConnection({ ...server, password: 'owner' })
    await getPostgresConnection({ ...server, password: 'owner' })
    await getPostgresConnection({ ...server, password: 'guess' })
    expect(opened).toEqual(['owner', 'guess'])
  })
})
