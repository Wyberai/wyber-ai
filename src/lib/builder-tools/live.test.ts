import { describe, expect, it, vi } from 'vitest'
import { createConnectedTools, DATABASE_QUERIES, describeDatabase, MAX_CALLS, named } from './live'

describe('reading the live database', () => {
  it('describes tables, columns and rules', async () => {
    const out = await describeDatabase(async sql => sql === DATABASE_QUERIES.tables ? [{ table_name: 'orders', locked: false, rows: 12 }]
      : sql === DATABASE_QUERIES.columns ? [{ table_name: 'orders', column_name: 'id', data_type: 'uuid' }]
      : [{ table_name: 'orders', policyname: 'own', cmd: 'SELECT', roles: '{authenticated}', qual: 'auth.uid() = user_id', with_check: null }])
    expect(out.content).toContain('orders (about 12 rows, row security OFF)')
    expect(out.content).toContain('columns: id uuid')
    expect(out.content).toContain('rule "own": SELECT for {authenticated} where auth.uid() = user_id')
  })

  it('only ever reads, and never the rows', () => {
    for (const sql of Object.values(DATABASE_QUERIES)) {
      expect(sql.startsWith('select ')).toBe(true)
      expect(sql).not.toMatch(/\b(insert|update|delete|drop|alter|create|truncate|grant)\b/i)
      expect(sql).not.toMatch(/from\s+public\./i)
    }
  })

  it('says so when it cannot read', async () => {
    expect((await describeDatabase(async () => { throw new Error('secret detail') })).isError).toBe(true)
  })
})

describe('using a connected service', () => {
  const connections = async () => [{ name: 'Menu', target: { url: 'https://menu.example/mcp' } }]
  const mcp = () => ({
    list: vi.fn(async () => ({ tools: [{ name: 'get_menu', description: 'Lists dishes', inputs: [] }], hidden: 0 })),
    run: vi.fn(async () => ({ text: 'Dosa 80', cut: false })),
  })

  it('needs the connection to be named by the person', async () => {
    expect(named('Menu', 'use my menu connection')).toBe(true)
    expect(named('Menu', 'add a dropdownmenu')).toBe(false)
    const calls = mcp()
    const out = await createConnectedTools(connections, 'add a footer', calls)({ connection: 'Menu', tool: 'get_menu' })
    expect(out.isError).toBe(true)
    expect(calls.run).not.toHaveBeenCalled()
  })

  it('lists, then reads, and stops after a few calls', async () => {
    const calls = mcp()
    const use = createConnectedTools(connections, 'show the dishes from Menu', calls)
    expect((await use({ connection: 'menu' })).content).toContain('get_menu')
    expect((await use({ connection: 'Menu', tool: 'get_menu', args: { n: 2 } })).content).toContain('Dosa 80')
    expect(calls.run).toHaveBeenCalledWith({ url: 'https://menu.example/mcp' }, 'get_menu', { n: '2' })
    for (let i = 2; i < MAX_CALLS; i++) await use({ connection: 'Menu' })
    expect((await use({ connection: 'Menu' })).isError).toBe(true)
  })
})
