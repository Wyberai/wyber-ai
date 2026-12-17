import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { invoiceData, invoiceHtml, invoiceUrl, parseInvoiceSettings, readInvoiceSettings, taxInside, validInvoiceKey, type InvoiceSettings } from './invoice'
import { configFileContent, parseCheckout, readConfig } from './config'

const S: InvoiceSettings = { businessName: 'Rane Traders', address: '12 Market Road\nBidar', taxId: '29ABCDE1234F1Z5', taxName: 'GST', taxRate: 18 }
const order = { id: '11111111-1111-4111-8111-111111111111', item_name: 'Rice 5kg', quantity: 2, amount: 118000, currency: 'INR' }

describe('invoice details', () => {
  it('are off without a business name', () => { expect(parseInvoiceSettings({})).toBeNull() })
  it('need an address, and a registration number before tax can be shown', () => {
    expect(parseInvoiceSettings({ businessName: 'A' })).toMatch(/address/)
    expect(parseInvoiceSettings({ businessName: 'A', address: 'B', taxRate: 18 })).toMatch(/registration/)
    expect(parseInvoiceSettings({ businessName: 'A', address: 'B', taxRate: 80, taxId: 'x' })).toMatch(/between/)
    expect(parseInvoiceSettings({ businessName: 'A', address: 'B' })).toMatchObject({ taxRate: 0 })
  })
  it('sit beside the price list without disturbing it', () => {
    const c = parseCheckout({ provider: 'stripe', currency: 'INR', items: { a: { name: 'A', amount: 500 } } })
    if (!c.ok) throw new Error(c.error)
    const files = { 'app-functions.json': { content: configFileContent(c.checkout, S) } }
    expect(readConfig(files).ok).toBe(true)
    expect(readInvoiceSettings(files)).toEqual(S)
    expect(readInvoiceSettings({ 'app-functions.json': { content: configFileContent(c.checkout) } })).toBeNull()
  })
})

describe('the sums', () => {
  it('splits the tax already inside the price, adding back to what was paid', () => {
    expect(taxInside(118000, 18)).toEqual({ net: 100000, tax: 18000 })
    for (const total of [1, 99, 101, 49999]) for (const rate of [0, 5, 12, 18, 28]) { const r = taxInside(total, rate); expect(r.net + r.tax).toBe(total) }
  })
  it('prints the number, the business, the tax and the total, and escapes typed text', () => {
    const html = invoiceHtml(7, invoiceData({ ...S, businessName: '<b>x</b>' }, order, 'a@b.com', new Date('2026-12-07T10:00:00Z')))
    for (const t of ['Tax invoice', 'No. 7', '2026-12-07', 'GST 18% (included)', '1180.00 INR', '180.00 INR', '29ABCDE1234F1Z5']) expect(html).toContain(t)
    expect(html).not.toContain('<b>x</b>')
  })
  it('does not call it a tax invoice when there is no tax', () => {
    expect(invoiceHtml(1, invoiceData({ ...S, taxRate: 0 }, order, null, new Date()))).not.toContain('Tax invoice')
  })
  it('the link opens only its own order', () => {
    process.env.MCP_INTERNAL_SECRET = 'test-secret'
    const u = new URL(invoiceUrl('https://wyberai.com', order.id)!)
    expect(validInvoiceKey(order.id, u.searchParams.get('t')!)).toBe(true)
    expect(validInvoiceKey('22222222-2222-4222-8222-222222222222', u.searchParams.get('t')!)).toBe(false)
  })
})

describe('numbering, on real Postgres', () => {
  const P1 = '00000000-0000-4000-8000-0000000000a1', P2 = '00000000-0000-4000-8000-0000000000a2'
  const o = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
  let db: PGlite
  const issue = async (p: string, orderId: string) => (await db.query<{ n: number }>(`select issue_invoice('${p}', '${orderId}', '{}') as n`)).rows[0].n
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;
      create table projects (id uuid primary key); create table app_orders (id uuid primary key);
      grant usage on schema public to anon, authenticated, service_role; alter default privileges in schema public grant all on tables to anon, authenticated;
      insert into projects values ('${P1}'), ('${P2}');`)
    for (let i = 1; i <= 6; i++) await db.exec(`insert into app_orders values ('${o(i)}')`)
    const sql = readFileSync('supabase/migrations/20261207170000_app_invoices.sql', 'utf8')
    await db.exec(sql); await db.exec(sql)
  }, 60_000)
  it('counts up per shop, and the same order keeps its number', async () => {
    expect(await issue(P1, o(1))).toBe(1)
    expect(await issue(P1, o(2))).toBe(2)
    expect(await issue(P1, o(1))).toBe(1)
    expect(await issue(P2, o(3))).toBe(1)
    expect(await issue(P1, o(4))).toBe(3)
  })
  it('only the server can issue or read', async () => {
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`)
      await expect(issue(P1, o(5))).rejects.toThrow(/permission denied/)
      await expect(db.query('select * from app_invoices')).rejects.toThrow(/permission denied/)
      await db.exec('reset role')
    }
  })
})
