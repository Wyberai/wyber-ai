import { describe, it, expect } from 'vitest'
import JSZip from 'jszip'
import { sqlDb, dollarTag, type Db, type ForeignKey } from './db'
import { restoreOrder, planRestore, restoreTable, insertBatch, restoreReason, BATCH } from './restore'
import { addBusiness, buildManifest, isBusinessZip, readManifest, readTable, withoutData, needsFromEnvExample, comingBackNote, DATA_DIR } from './package'

/** A small in-memory database: tables of rows, links between tables, and the same rules the real one has (no duplicate ids, links must resolve). */
function memoryDb(seed: Record<string, Record<string, unknown>[]>, keys: ForeignKey[] = [], links: Record<string, { col: string; to: string }> = {}): Db & { data: Record<string, Record<string, unknown>[]> } {
  const data: Record<string, Record<string, unknown>[]> = JSON.parse(JSON.stringify(seed))
  return {
    data,
    async tables() { return Object.keys(data) },
    async count(t) { return data[t].length },
    async page(t, offset, limit) { return data[t].slice(offset, offset + limit) },
    async foreignKeys() { return keys },
    async insert(t, rows) {
      for (const r of rows) {
        if (data[t].some(x => x.id === r.id)) throw new Error('duplicate key value violates unique constraint')
        const link = links[t]
        if (link && r[link.col] != null && !data[link.to].some(x => x.id === r[link.col])) throw new Error('violates foreign key constraint')
      }
      data[t].push(...rows.map(r => ({ ...r })))
    },
  }
}

describe('restoreOrder', () => {
  it('puts a table before the ones that point at it', () => {
    expect(restoreOrder(['orders', 'order_items', 'customers'], [{ table: 'orders', references: 'customers' }, { table: 'order_items', references: 'orders' }])).toEqual(['customers', 'orders', 'order_items'])
  })
  it('keeps every table when two point at each other, and ignores a table pointing at itself', () => {
    const out = restoreOrder(['a', 'b', 'c'], [{ table: 'a', references: 'b' }, { table: 'b', references: 'a' }, { table: 'c', references: 'c' }])
    expect([...out].sort()).toEqual(['a', 'b', 'c'])
    expect(out[0]).toBe('c')
  })
})

describe('restoreReason', () => {
  it('explains rows that belong to people who are not in the new database', () => {
    expect(restoreReason(new Error('insert violates foreign key constraint "orders_user_id_fkey" Key (user_id) is not present in table "users"'))).toMatch(/sign up/i)
  })
  it('never shows the raw database text', () => {
    expect(restoreReason(new Error('permission denied for table secret_stuff'))).not.toMatch(/secret_stuff/)
  })
})

describe('the exit package file', () => {
  const manifest = buildManifest('Tiffin shop', [{ name: 'customers', rows: 2 }], ['VITE_SUPABASE_URL'], new Date('2026-12-09T00:00:00Z'))
  it('adds a manifest, the rows and a note on coming back', async () => {
    const zip = new JSZip(); zip.file('package.json', '{}')
    addBusiness(zip, manifest, { customers: [{ id: 1 }, { id: 2 }] })
    expect(isBusinessZip(zip)).toBe(true)
    expect((await readManifest(zip))?.app).toBe('Tiffin shop')
    expect(await readTable(zip, 'customers')).toEqual([{ id: 1 }, { id: 2 }])
    expect(await zip.file('docs/COMING-BACK.md')!.async('string')).toMatch(/Bring my data back/)
  })
  it('says what is not carried, plainly', () => {
    expect(comingBackNote(manifest)).toMatch(/Logins/)
  })
  it('drops the rows for importing the app, and keeps everything else', async () => {
    const zip = new JSZip(); zip.file('package.json', '{"a":1}')
    addBusiness(zip, manifest, { customers: [{ id: 1 }] })
    const slim = await withoutData(zip, JSZip)
    expect(Object.keys(slim.files).some(p => p.startsWith(DATA_DIR))).toBe(false)
    expect(await slim.file('package.json')!.async('string')).toBe('{"a":1}')
    expect(slim.file('WYBER_BUSINESS.json')).toBeTruthy()
  })
  it('does not call an ordinary project ZIP a business copy, and ignores damaged ones', async () => {
    const plain = new JSZip(); plain.file('package.json', '{}')
    expect(isBusinessZip(plain)).toBe(false)
    const broken = new JSZip(); broken.file('WYBER_BUSINESS.json', '{not json')
    expect(await readManifest(broken)).toBeNull()
  })
  it('lists setting names and never values', () => {
    expect(needsFromEnvExample('VITE_SUPABASE_URL=\nRAZORPAY_KEY_SECRET=abc123\n# comment')).toEqual(['VITE_SUPABASE_URL', 'RAZORPAY_KEY_SECRET'])
  })
})

describe('restoring rows', () => {
  it('adds to empty tables and leaves a table that already has records alone', async () => {
    const db = memoryDb({ a: [], b: [{ id: 9 }] })
    expect(await restoreTable(db, 'a', [{ id: 1 }, { id: 2 }])).toMatchObject({ added: 2 })
    expect(await restoreTable(db, 'b', [{ id: 1 }])).toMatchObject({ added: 0, skipped: 'has-rows' })
    expect(db.data.b).toEqual([{ id: 9 }])
  })
  it('reports a table that does not exist yet', async () => {
    expect(await restoreTable(memoryDb({}), 'ghost', [{ id: 1 }])).toMatchObject({ skipped: 'no-table' })
  })
  it('says how far it got when the database refuses a batch', async () => {
    const rows = Array.from({ length: BATCH + 10 }, (_, i) => ({ id: i < BATCH ? i : 0 }))
    const r = await restoreTable(memoryDb({ t: [] }), 't', rows)
    expect(r.added).toBe(BATCH)
    expect(r.problem).toMatch(/already in the table/)
  })
  it('refuses the first batch of a table that has rows, but lets a later batch continue', async () => {
    const db = memoryDb({ t: [{ id: 1 }] })
    expect(await insertBatch(db, 't', [{ id: 2 }], true)).toEqual({ skipped: 'has-rows' })
    expect(await insertBatch(db, 't', [{ id: 2 }], false)).toEqual({ added: 1 })
  })
  it('refuses an oversize batch', async () => {
    expect(await insertBatch(memoryDb({ t: [] }), 't', Array.from({ length: BATCH + 1 }, (_, i) => ({ id: i })), true)).toEqual({ problem: 'That batch is too large.' })
  })
  it('plans in link order (a table before the ones that point at it) and marks each table', async () => {
    const db = memoryDb({ customers: [], orders: [{ id: 1 }] , notes: [] }, [{ table: 'orders', references: 'customers' }])
    const plan = await planRestore(db, [{ table: 'orders', rows: 3 }, { table: 'customers', rows: 2 }, { table: 'ghost', rows: 1 }, { table: 'notes', rows: 0 }])
    expect(plan.map(p => [p.table, p.state])).toEqual([['customers', 'ready'], ['ghost', 'no-table'], ['notes', 'no-rows'], ['orders', 'has-rows']])
  })
})

describe('the way out and the way back (round trip)', () => {
  it('copies a business out into a ZIP, and restores the same records into a new empty database', async () => {
    const original = memoryDb(
      { customers: [{ id: 1, name: 'Asha' }, { id: 2, name: 'Ravi' }], orders: Array.from({ length: 1200 }, (_, i) => ({ id: i + 1, customer_id: (i % 2) + 1, total: 100 + i })) },
      [{ table: 'orders', references: 'customers' }], { orders: { col: 'customer_id', to: 'customers' } })
    // out: page through every table, as the browser does
    const data: Record<string, unknown[]> = {}
    for (const t of await original.tables()) {
      const rows: unknown[] = []
      for (let o = 0; o < (await original.count(t)); o += 1000) rows.push(...(await original.page(t, o, 1000)))
      data[t] = rows
    }
    const zip = new JSZip(); zip.file('package.json', '{}')
    addBusiness(zip, buildManifest('Shop', Object.keys(data).map(n => ({ name: n, rows: data[n].length })), []), data)
    const file = await zip.generateAsync({ type: 'uint8array' })

    // back: a brand new database with the same empty tables
    const fresh = memoryDb({ customers: [], orders: [] }, [{ table: 'orders', references: 'customers' }], { orders: { col: 'customer_id', to: 'customers' } })
    const read = await JSZip.loadAsync(file)
    const manifest = (await readManifest(read))!
    const plan = await planRestore(fresh, manifest.tables.map(t => ({ table: t.name, rows: t.rows })))
    expect(plan.map(p => p.table)).toEqual(['customers', 'orders'])
    for (const line of plan) {
      const rows = (await readTable(read, line.table))!
      const report = await restoreTable(fresh, line.table, rows)
      expect(report).toMatchObject({ wanted: line.rows, added: line.rows })
    }
    expect(fresh.data).toEqual(original.data)

    // restoring again changes nothing
    for (const t of ['customers', 'orders']) expect(await restoreTable(fresh, t, (await readTable(read, t))!)).toMatchObject({ skipped: 'has-rows' })
    expect(fresh.data).toEqual(original.data)
  })
})

describe('the SQL it sends', () => {
  const calls: string[] = []
  const run = async (q: string) => {
    calls.push(q)
    if (/information_schema/.test(q)) return [{ column_name: 'total_cents' }]
    return []
  }
  it('quotes names and keeps a hostile row inside the quoted block', async () => {
    calls.length = 0
    const evil = { id: 1, 'name': "x'); drop table users; --", total_cents: 5, note: '$$ ; drop table users ; $$' }
    await sqlDb(run).insert('my "table"', [evil])
    const q = calls.find(c => c.startsWith('insert'))!
    const tag = /(\$w[a-z0-9]+\$)/.exec(q)![1]
    expect(q).toContain('public."my ""table"""')
    expect(q.split(tag).length).toBe(3)
    expect(q.split(' overriding')[0]).not.toMatch(/total_cents/)
    expect(JSON.stringify(evil).includes(tag)).toBe(false)
  })
  it('a tag never appears in the text it protects', () => {
    for (let i = 0; i < 50; i++) { const t = dollarTag('$wabc$ and $w123$'); expect('$wabc$ and $w123$'.includes(t)).toBe(false) }
  })
  it('reads pages in a stable order and counts as a number', async () => {
    calls.length = 0
    await sqlDb(async q => { calls.push(q); return /count/.test(q) ? [{ total: '7' }] : [] }).page('t', 2000, 1000)
    expect(calls[0]).toMatch(/order by tableoid, ctid offset 2000 limit 1000/)
    expect(await sqlDb(async () => [{ total: '7' }]).count('t')).toBe(7)
  })
  it('refuses a database that answers with something odd', async () => {
    await expect(sqlDb(async () => ({ weird: true })).tables()).rejects.toThrow()
  })
})
