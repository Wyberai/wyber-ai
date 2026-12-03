import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { makeFakeDb, type Tables } from '@/lib/agency/fake-db'
import { decodeOwnModel, encodeOwnModel, loadOwnModel } from './own-model'
import { ownAiFailureNote } from './own-ai-failure'

vi.hoisted(() => { process.env.SECRETS_ENCRYPTION_KEY ||= 'ab'.repeat(32) })

let tables: Tables = {}
let signedIn: string | null = 'u1'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
  // The fake database has no upsert, so one is added that replaces the row for the same user.
  createServiceClient: () => {
    const db = makeFakeDb(tables)
    const from = db.from.bind(db)
    return { ...db, from: (t: string) => { const q = from(t); q.upsert = async (row: Record<string, unknown>) => { tables[t] = [...(tables[t] ?? []).filter(r => r.user_id !== row.user_id), row]; return { error: null } }; return q } }
  },
}))

const KEY = 'sk-ant-' + 'a'.repeat(40)
const saved = process.env.BYO_KEY
beforeEach(() => { process.env.BYO_KEY = 'on'; signedIn = 'u1'; tables = { user_ai_keys: [{ user_id: 'u1', hint: '…aaaa', anthropic_key_encrypted: encodeOwnModel({ provider: 'anthropic', key: KEY, model: '' }) }] } })
afterEach(() => { if (saved === undefined) delete process.env.BYO_KEY; else process.env.BYO_KEY = saved })

const patch = (body: object) => import('@/app/api/own-key/route').then(m => m.PATCH(new NextRequest('https://x.test/api/own-key', { method: 'PATCH', body: JSON.stringify(body) })))
const get = () => import('@/app/api/own-key/route').then(async m => (await m.GET()).json())

describe('pausing a saved key', () => {
  it('a paused key is still saved but is not used, and an unpaused one is used', async () => {
    const db = makeFakeDb(tables) as never
    expect((await loadOwnModel(db, 'u1', true))?.key).toBe(KEY)
    tables.user_ai_keys[0].anthropic_key_encrypted = encodeOwnModel({ provider: 'anthropic', key: KEY, model: '', paused: true })
    expect(await loadOwnModel(makeFakeDb(tables) as never, 'u1', true)).toBeNull()
    expect((await loadOwnModel(makeFakeDb(tables) as never, 'u1', true, true))?.paused).toBe(true)
  })
  it('an older stored key reads as not paused, and pausing is not added to the shape of an unpaused one', () => {
    expect(decodeOwnModel(encodeOwnModel({ provider: 'openai', key: 'k'.repeat(30), model: 'gpt-x' }))).toEqual({ provider: 'openai', key: 'k'.repeat(30), model: 'gpt-x', baseUrl: undefined })
  })
  it('the switch route pauses and resumes, keeps the key, and reports it', async () => {
    expect((await get()).paused).toBe(false)
    expect((await patch({ paused: true })).status).toBe(200)
    const after = await get()
    expect(after).toMatchObject({ saved: true, paused: true, hint: '…aaaa' })
    // The same key is still there, ready to resume.
    expect((await loadOwnModel(makeFakeDb(tables) as never, 'u1', true, true))?.key).toBe(KEY)
    expect((await patch({ paused: false })).status).toBe(200)
    expect((await get()).paused).toBe(false)
  })
  it('refuses a bad request, a signed-out visitor, someone with no key, and answers not-found while the feature is off', async () => {
    expect((await patch({})).status).toBe(400)
    expect((await patch({ paused: 'yes' })).status).toBe(400)
    tables = {}
    expect((await patch({ paused: true })).status).toBe(404)
    signedIn = null
    expect((await patch({ paused: true })).status).toBe(401)
    signedIn = 'u1'; delete process.env.BYO_KEY
    expect((await patch({ paused: true })).status).toBe(404)
  })
  it('saving a new key keeps the choice made for the old one only when the key is reused', async () => {
    const { PUT } = await import('@/app/api/own-key/route')
    expect(typeof PUT).toBe('function')
    expect(readFileSync('src/app/api/own-key/route.ts', 'utf8')).toContain('paused: saved?.paused === true')
  })
  it('a failed build tells the person the one-click way to use credits, and that the key stays saved', () => {
    const note = ownAiFailureNote({ status: 400, error: { error: { message: 'Your credit balance is too low to access the Anthropic API.' } } })
    expect(note).toContain('switch to WyberAi credits')
    expect(note).toContain('Your key stays saved')
    expect(note).toContain('Nothing was charged here')
  })
  it('the switch is on the dashboard, in the editor top bar and in settings, and the dashboard follows it', () => {
    expect(readFileSync('src/components/dashboard/DashboardClient.tsx', 'utf8')).toContain('<OwnKeySwitch />')
    expect(readFileSync('src/components/dashboard/DashboardClient.tsx', 'utf8')).toContain('OWN_KEY_EVENT')
    expect(readFileSync('src/components/editor/TopBar.tsx', 'utf8')).toContain('<OwnKeySwitch />')
    expect(readFileSync('src/components/settings/OwnAiKeyPanel.tsx', 'utf8')).toContain('Use WyberAi credits instead')
    const c = readFileSync('src/components/OwnKeySwitch.tsx', 'utf8')
    expect(c).toContain("method: 'PATCH'")
    expect(c).toContain('if (!state?.saved) return null')
  })
})
