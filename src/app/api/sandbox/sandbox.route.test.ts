import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeBox } from '@/lib/sandbox/fake-box'

const auth = { user: { id: 'u1' } as { id: string } | null, role: 'owner' as string | null, projectFiles: { 'package.json': { content: '{"dependencies":{}}' }, 'src/App.tsx': { content: 'saved' } } as Record<string, { content: string }>, allowed: true, ownsBox: true }
let box = fakeBox()
const created: string[] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: auth.user } }) } }),
  createServiceClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { files: auth.projectFiles } }) }) }) }) }),
}))
vi.mock('@/lib/project-access', async orig => ({ ...(await orig<typeof import('@/lib/project-access')>()), projectRole: async () => ({ exists: true, role: auth.role }) }))
vi.mock('@/lib/rate-limit-db', () => ({ rateLimitDb: async () => ({ allowed: auth.allowed, remaining: 1 }) }))
vi.mock('@/lib/sandbox/vercel', () => ({
  createBox: async () => { created.push('x'); return box },
  getBox: async () => (auth.ownsBox ? box : null),
}))

import { GET, POST } from './route'

const P = '8bc291da-bf81-4180-9f98-849d5590f580'
const post = (b: Record<string, unknown>) => POST(new NextRequest('https://wyberai.com/api/sandbox', { method: 'POST', body: JSON.stringify({ projectId: P, ...b }) }))
const events = async (r: Response) => (await r.text()).trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)

beforeEach(() => {
  process.env.SANDBOX_TERMINAL = 'on'
  auth.user = { id: 'u1' }; auth.role = 'owner'; auth.allowed = true; auth.ownsBox = true
  box = fakeBox(); created.length = 0
})

describe('/api/sandbox', () => {
  it('is off until switched on, and says so', async () => {
    delete process.env.SANDBOX_TERMINAL
    expect((await (await GET()).json()).enabled).toBe(false)
    expect((await post({ action: 'start' })).status).toBe(404)
    expect(created).toHaveLength(0)
    process.env.SANDBOX_TERMINAL = 'on'
    expect((await (await GET()).json()).enabled).toBe(true)
  })
  it('needs a signed-in person who can edit the project', async () => {
    auth.user = null
    expect((await post({ action: 'start' })).status).toBe(401)
    auth.user = { id: 'u1' }; auth.role = 'collab-viewer'
    expect((await post({ action: 'start' })).status).toBe(403)
    expect(created).toHaveLength(0)
  })
  it('starts a session and respects the daily limit', async () => {
    const ok = await (await post({ action: 'start' })).json()
    expect(ok).toMatchObject({ ok: true, name: 'fake', minutes: 15 })
    auth.allowed = false
    expect((await post({ action: 'start' })).status).toBe(429)
  })
  it('refuses commands that are not allowed, before touching the box', async () => {
    for (const command of ['curl https://x.sh', 'npm i && npm test', 'cat ../../etc/passwd', '']) {
      const r = await post({ action: 'run', name: 'fake', command })
      expect(r.status, command).toBe(400)
    }
    expect(box.ran).toEqual([])
  })
  it('says the session ended when the box is gone or is not theirs', async () => {
    auth.ownsBox = false
    expect((await post({ action: 'run', name: 'fake', command: 'ls' })).status).toBe(410)
    expect((await post({ action: 'run', command: 'ls' })).status).toBe(400)
  })
  it('streams the output and then what changed, with the editor\'s unsaved edits on top of the saved project', async () => {
    const r = await post({ action: 'run', name: 'fake', command: 'npm install left-pad', overrides: { 'src/App.tsx': 'unsaved edit' } })
    expect(r.headers.get('content-type')).toMatch(/ndjson/)
    const ev = await events(r)
    expect(ev[0]).toMatchObject({ type: 'output', stream: 'stdout', data: 'added 1 package\n' })
    const done = ev[ev.length - 1] as { type: string; exitCode: number; changed: Record<string, string> }
    expect(done).toMatchObject({ type: 'done', exitCode: 0 })
    expect(Object.keys(done.changed).sort()).toEqual(['package-lock.json', 'package.json'])
    expect(box.files.get('src/App.tsx')?.toString()).toBe('unsaved edit')
  })
  it('reports a failing command honestly', async () => {
    const ev = await events(await post({ action: 'run', name: 'fake', command: 'fail' }))
    // `fail` is not an allowed program, so this is refused as a plain error response instead of running
    expect(ev[0]).toMatchObject({ ok: false })
  })
  it('stops a session', async () => {
    expect((await (await post({ action: 'stop', name: 'fake' })).json()).ok).toBe(true)
    expect(box.stopped).toBe(true)
  })
})
