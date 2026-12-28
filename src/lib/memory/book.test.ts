import { describe, it, expect, afterEach, vi } from 'vitest'
import { pick, memoryPrompt, recallFor, learnFrom, type Item } from './book'

const USER = 'u1'
const item = (id: string, content: string, extra: Partial<Item> = {}): Item => ({ id, project_id: null, kind: 'fact', content, updated_at: '2026-12-01', ...extra })

/** A small stand-in database: every filter narrows the rows, writes are applied. */
function fakeDb(tables: Record<string, Record<string, unknown>[]>) {
  const from = (name: string) => {
    const rows = (tables[name] ??= [])
    const filters: ((r: Record<string, unknown>) => boolean)[] = []
    let patch: Record<string, unknown> | null = null
    let remove = false
    const hit = () => rows.filter(r => filters.every(f => f(r)))
    const run = () => {
      const found = hit()
      if (patch) found.forEach(r => Object.assign(r, patch))
      if (remove) found.forEach(r => rows.splice(rows.indexOf(r), 1))
      return { data: found, error: null }
    }
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q,
      eq: (c: string, v: unknown) => (filters.push(r => r[c] === v), q),
      is: (c: string, v: unknown) => (filters.push(r => (r[c] ?? null) === v), q),
      in: (c: string, v: unknown[]) => (filters.push(r => v.includes(r[c])), q),
      update: (p: Record<string, unknown>) => (patch = p, q),
      delete: () => (remove = true, q),
      insert: async (more: Record<string, unknown>[]) => (more.forEach((r, i) => rows.push({ id: `new${rows.length + i}`, updated_at: 'now', ...r })), { error: null }),
      maybeSingle: async () => ({ data: hit()[0] ?? null, error: null }),
      then: (done: (v: unknown) => unknown) => done(run()),
    }
    return q
  }
  return { from, tables }
}

const project = (id: string, extra: Record<string, unknown> = {}) => ({ id, user_id: USER, name: id, knowledge: '', ...extra })
const model = (input: unknown) => ({ messages: { create: vi.fn(async (_request: unknown) => ({ content: [{ type: 'tool_use', input }] })) } })

vi.mock('@/lib/project-access', () => ({ canEditProject: async (_db: unknown, user: string, id: string) => user === 'u1' && id !== 'theirs' }))

afterEach(() => vi.unstubAllEnvs())
const on = () => vi.stubEnv('NEXT_PUBLIC_FULL_MEMORY', 'on')

describe('choosing what to send', () => {
  it('sends everything when it fits, and keeps standing and related facts when it does not', () => {
    const all = [item('1', 'Sells water cans in Mysuru', { kind: 'business' }), item('2', 'Invoices need the tax number'), item('3', 'Likes long walks on holidays')]
    expect(pick(all, 'anything')).toHaveLength(3)
    expect(pick(all, 'print invoices with the tax number', 60).map(i => i.id).sort()).toEqual(['1', '2'])
  })
  it('says nothing when there is nothing', () => expect(memoryPrompt([])).toBe(''))
  it('asks for the facts to be used without announcing them', () => expect(memoryPrompt([], ['I sell water cans'])).toContain('never say that you remember'))
})

describe('recall', () => {
  const tables = () => ({
    projects: [project('p1'), project('p2'), project('client', { knowledge: 'do not use my personal rules' })],
    memory_items: [{ ...item('1', 'Sells water cans in Mysuru'), user_id: USER }, { ...item('2', 'Deposit is taken for each can', { project_id: 'p1' }), user_id: USER }, { ...item('3', 'Someone else secret'), user_id: 'u2' }],
    project_messages: [{ project_id: 'p2', role: 'user', content: 'show monthly water delivery bills' }, { project_id: 'client', role: 'user', content: 'client monthly water delivery plan' }],
  })

  it('is off unless switched on', async () => {
    expect(await recallFor(fakeDb(tables()), USER, 'p1', 'monthly water bills')).toBe('')
  })
  it('brings the person, the project and their other chats, never another person or a kept-apart project', async () => {
    on()
    const text = await recallFor(fakeDb(tables()), USER, 'p1', 'monthly water delivery bills')
    expect(text).toContain('Sells water cans')
    expect(text).toContain('Deposit is taken')
    expect(text).toContain('In "p2"')
    expect(text).not.toContain('Someone else')
    expect(text).not.toContain('client monthly')
  })
  it('keeps the person out of a project set to skip their rules', async () => {
    on()
    const text = await recallFor(fakeDb(tables()), USER, 'client', 'monthly water delivery bills')
    expect(text).not.toContain('Sells water cans')
    expect(text).not.toContain('In "p2"')
  })
  it('gives nothing from a project the person cannot edit', async () => {
    on()
    expect(await recallFor(fakeDb(tables()), USER, 'theirs', 'water cans')).not.toContain('Deposit')
  })
  it('stops when the person switches memory off', async () => {
    on()
    expect(await recallFor(fakeDb({ ...tables(), memory_settings: [{ user_id: USER, enabled: false }] }), USER, 'p1', 'water')).toBe('')
  })
})

describe('learning', () => {
  it('adds, corrects and forgets only what it was shown, and stores no keys', async () => {
    on()
    const db = fakeDb({ projects: [project('p1')], memory_items: [{ ...item('1', 'City is Pune'), user_id: USER }, { ...item('2', 'Old rule'), user_id: USER }, { ...item('9', 'Not theirs'), user_id: 'u2' }] })
    const client = model({ add: [{ about: 'project', kind: 'rule', content: 'No delivery on Sunday' }, { about: 'person', kind: 'fact', content: 'Key is sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' }], change: [{ id: '1', content: 'City is Mysuru' }, { id: '9', content: 'hijacked' }], forget: ['2', '9'] })
    await learnFrom(db, client as never, { userId: USER, projectId: 'p1', said: 'we moved to Mysuru, no delivery on Sunday' })
    const kept = db.tables.memory_items.map(r => r.content)
    expect(kept).toContain('City is Mysuru')
    expect(kept).toContain('No delivery on Sunday')
    expect(kept).toContain('Not theirs')
    expect(kept).not.toContain('Old rule')
    expect(kept.join(' ')).not.toContain('abcdefghijklmnopqrstuvwxyz')
  })
  it('records nothing about the person inside a kept-apart project', async () => {
    on()
    const db = fakeDb({ projects: [project('client', { knowledge: 'do not use my rules' })], memory_items: [] })
    await learnFrom(db, model({ add: [{ about: 'person', kind: 'fact', content: 'Client detail' }], change: [], forget: [] }) as never, { userId: USER, projectId: 'client', said: 'this client sells shoes' })
    expect(db.tables.memory_items).toHaveLength(0)
  })
  it('asks no model while switched off', async () => {
    const client = model({})
    await learnFrom(fakeDb({}), client as never, { userId: USER, projectId: null, said: 'we sell water cans' })
    expect(client.messages.create).not.toHaveBeenCalled()
  })
})
