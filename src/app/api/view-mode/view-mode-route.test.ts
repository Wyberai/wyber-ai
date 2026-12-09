import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const world = { user: null as null | { id: string; user_metadata: Record<string, unknown> }, github: [] as unknown[], supa: [] as unknown[], error: null as unknown, saveError: null as unknown }
const update = vi.fn()
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: world.user } }), updateUser: async (v: unknown) => { update(v); return { error: world.saveError } } },
    from: (table: string) => {
      const result = { data: table === 'github_connections' ? world.github : world.supa, error: world.error }
      const q = { select: () => q, eq: () => q, in: () => q, limit: async () => result }
      return q
    },
  }),
}))

import { GET, PUT } from './route'

const put = (body: unknown) => PUT(new NextRequest('https://x.test/api/view-mode', { method: 'PUT', body: JSON.stringify(body) }))
beforeEach(() => { Object.assign(world, { user: { id: 'u1', user_metadata: {} }, github: [], supa: [], error: null, saveError: null }); update.mockReset() })

describe('which view an account starts in', () => {
  it('uses the saved choice, without looking at anything else', async () => {
    world.user!.user_metadata = { view_mode: 'simple' }
    world.github = [{}]
    expect(await (await GET()).json()).toEqual({ mode: 'simple' })
    expect(update).not.toHaveBeenCalled()
  })
  it.each([['GitHub', { github: [{}] }], ['Supabase', { supa: [{}] }]])('starts someone using %s in Developer mode, and saves that', async (_n, change) => {
    Object.assign(world, change)
    expect(await (await GET()).json()).toEqual({ mode: 'developer' })
    expect(update).toHaveBeenCalledWith({ data: { view_mode: 'developer' } })
  })
  it('starts everyone else in General', async () => {
    expect(await (await GET()).json()).toEqual({ mode: 'simple' })
    expect(update).toHaveBeenCalledWith({ data: { view_mode: 'simple' } })
  })
  it('decides and saves nothing when connections cannot be checked', async () => {
    world.error = { message: 'down' }
    expect(await (await GET()).json()).toEqual({ mode: null })
    expect(update).not.toHaveBeenCalled()
  })
  it('lets a signed-in person change it, and nobody else', async () => {
    expect((await put({ mode: 'developer' })).status).toBe(200)
    expect((await put({ mode: 'admin' })).status).toBe(400)
    world.saveError = { message: 'no' }
    expect((await put({ mode: 'simple' })).status).toBe(500)
    world.user = null
    expect((await put({ mode: 'developer' })).status).toBe(401)
    expect((await GET()).status).toBe(401)
  })
})
