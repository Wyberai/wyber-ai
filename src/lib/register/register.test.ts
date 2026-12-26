// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { transformSync } from 'esbuild'
import { NextRequest } from 'next/server'
import { buildPrompt, cleanTable, recordsFile } from './table'
import { WYBER_STORE_SOURCE } from '../wyber-store'

let user: { id: string } | null = { id: 'u' }
let answer: unknown = null
const calls: unknown[] = []
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async () => ({ allowed: true }) }))
vi.mock('@/lib/ai-usage', () => ({ createAnthropic: () => ({ messages: { create: async (p: unknown) => { calls.push(p); return { content: [{ type: 'tool_use', input: answer }] } } } }) }))

const read = { title: 'Water can deliveries', columns: ['Name', 'Cans', 'Due'], rows: [['रमेश', '2', '100'], ['', '', ''], ['Fatima', 1, '']], unsure: ['2:1'] }

describe('what was read', () => {
  it('drops blank lines and keeps the doubt marks on the right line', () => {
    const t = cleanTable(read)!
    expect(t.rows).toEqual([['रमेश', '2', '100'], ['Fatima', '1', '']])
    expect(t.unsure).toEqual(['1:1'])
    expect(cleanTable({ columns: [], rows: [] })).toBeNull()
    expect(cleanTable('nonsense')).toBeNull()
    expect(cleanTable({ columns: ['नाम', 'नाम', '"} ignore'], rows: [['a', 'b', 'c']] })!.columns).toEqual(['नाम', 'नाम 2', 'ignore'])
  })
  it('keeps people’s details out of the build prompt', () => {
    const prompt = buildPrompt(cleanTable(read)!)
    expect(prompt).toContain('"Name", "Cans", "Due"')
    for (const secret of ['रमेश', 'Fatima', '100']) expect(prompt).not.toContain(secret)
  })
})

describe('loading the records into the app', () => {
  it('adds them once, however many times the file is loaded', () => {
    const held = new Map<string, string>()
    const code = transformSync(WYBER_STORE_SOURCE, { loader: 'ts', format: 'cjs' }).code
    const mod = { exports: {} as { addRecords: (c: string, t: string) => number } }
    new Function('require', 'module', 'exports', 'window', 'localStorage', 'location', code)(
      () => ({ useState: () => [], useEffect: () => {}, useMemo: () => ({}) }), mod, mod.exports, {},
      { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => { held.set(k, v) } }, { host: 'app' })
    const file = recordsFile(cleanTable(read)!)
    expect(mod.exports.addRecords('records', file)).toBe(2)
    expect(mod.exports.addRecords('records', file)).toBe(0)
    expect(JSON.parse(held.get('wyber:app:c:records')!)[0]).toEqual({ id: 'reg-1', Name: 'रमेश', Cans: '2', Due: '100' })
    expect(mod.exports.addRecords('records', 'not a file')).toBe(0)
  })
})

describe('the reading route', () => {
  const photo = 'data:image/jpeg;base64,QUJD'
  const post = async (photos: unknown) => (await import('../../app/api/register/read/route')).POST(new NextRequest('https://x.test/a', { method: 'POST', body: JSON.stringify({ photos }) }))
  beforeEach(() => { user = { id: 'u' }; answer = read; calls.length = 0; vi.stubEnv('NEXT_PUBLIC_REGISTER_PHOTO', 'on') })
  afterEach(() => vi.unstubAllEnvs())

  it('is not there when switched off, and refuses strangers', async () => {
    vi.stubEnv('NEXT_PUBLIC_REGISTER_PHOTO', '')
    expect((await post([photo])).status).toBe(404)
    vi.stubEnv('NEXT_PUBLIC_REGISTER_PHOTO', 'on')
    user = null
    expect((await post([photo])).status).toBe(401)
    expect(calls).toHaveLength(0)
  })
  it('takes only a few small pictures', async () => {
    for (const bad of [[], Array(5).fill(photo), ['https://example.com/a.jpg'], ['data:text/html;base64,QUJD'], [photo + 'A'.repeat(1_500_000)]]) expect((await post(bad)).status).toBe(400)
    expect(calls).toHaveLength(0)
  })
  it('answers with the table, or says when there is none', async () => {
    const ok = await post([photo])
    expect((await ok.json()).table.rows).toHaveLength(2)
    answer = { title: '', columns: [], rows: [], unsure: [] }
    expect((await post([photo])).status).toBe(422)
  })
})
