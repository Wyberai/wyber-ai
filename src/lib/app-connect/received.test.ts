import { describe, expect, it } from 'vitest'
import { handleFormEntry, type Ctx } from './handler'
import type { Choices } from './destinations'

const PID = '0a1b2c3d-1111-4222-8333-444455556666'

describe('telling the owner a form arrived', () => {
  const make = (choices: Choices, published = true) => {
    const heard: { owner: string; project: string; name: string | null }[] = []
    const ctx: Ctx = {
      ip: '1.1.1.1',
      store: { project: async id => (id === PID ? { id, user_id: 'OWNER', name: 'Sweet Crumb', is_public: published, published_url: published ? 'https://x.test' : null } : null), choices: async () => choices, ownerEmail: async () => 'owner@shop.test' },
      allow: async () => true, run: async () => {}, broken: async () => {},
      received: async (owner, project, name) => { heard.push({ owner, project, name }) },
    }
    return { heard, send: (body: Record<string, unknown>) => handleFormEntry({ projectId: PID, ...body }, ctx) }
  }

  it('rings once for a real entry that is going somewhere, and names the app, not the visitor', async () => {
    const { heard, send } = make({ gmail: { on: true } })
    await send({ fields: { email: 'visitor@example.com', message: 'hi' } })
    expect(heard).toEqual([{ owner: 'OWNER', project: PID, name: 'Sweet Crumb' }])
    expect(JSON.stringify(heard)).not.toContain('visitor@')
  })
  it('stays quiet for a robot, an empty entry, an app nobody can see, and an app that sends nowhere', async () => {
    const a = make({ gmail: { on: true } })
    await a.send({ fields: { email: 'a@b.co', message: 'hi' }, trap: 'filled' })
    await a.send({ fields: { q: 'bread' } })
    expect(a.heard).toEqual([])
    const b = make({ gmail: { on: true } }, false)
    await b.send({ fields: { email: 'a@b.co', message: 'hi' } })
    expect(b.heard).toEqual([])
    const c = make({})
    await c.send({ fields: { email: 'a@b.co', message: 'hi' } })
    expect(c.heard).toEqual([])
  })
  it('does not let a failing notice stop the entry from being sent', async () => {
    const ran: string[] = []
    const ctx: Ctx = {
      ip: '1.1.1.1',
      store: { project: async id => ({ id, user_id: 'OWNER', name: 'X', is_public: true, published_url: 'https://x.test' }), choices: async () => ({ gmail: { on: true } }), ownerEmail: async () => 'o@x.test' },
      allow: async () => true, run: async (_o, job) => { ran.push(job.action) }, broken: async () => {},
      received: async () => { throw new Error('bell is down') },
    }
    expect(await handleFormEntry({ projectId: PID, fields: { email: 'a@b.co', message: 'hi' } }, ctx)).toEqual({ status: 200, body: { ok: true } })
    expect(ran).toEqual(['GMAIL_SEND_EMAIL'])
  })
})
