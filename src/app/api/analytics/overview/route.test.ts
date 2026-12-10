import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let user: { id: string } | null
let mayOpen: boolean
let viewsWithNew: unknown[] | null   // null: the new columns are not there yet
let viewsOld: unknown[]
let events: unknown[] | null         // null: the events table is not there yet
let asked: string[]

const NOW = Date.now()
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString()
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0 Mobile Safari/537.36'

vi.mock('@/lib/project-access', () => ({ mayActOnProject: async () => mayOpen }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
  createAdminClient: async () => ({
    from: (table: string) => {
      let columns = ''
      const q: Record<string, unknown> = {}
      q.select = (c: string) => { columns = c; return q }
      q.eq = () => q; q.gte = () => q; q.order = () => q
      q.limit = async () => {
        asked.push(`${table}:${columns.includes('country') ? 'new' : 'old'}`)
        if (table === 'page_views') return columns.includes('country') ? (viewsWithNew ? { data: viewsWithNew, error: null } : { data: null, error: { message: 'column does not exist' } }) : { data: viewsOld, error: null }
        return events ? { data: events, error: null } : { data: null, error: { message: 'relation does not exist' } }
      }
      return q
    },
  }),
}))

import { GET } from './route'
const get = (qs: string) => GET(new NextRequest('http://t/api/analytics/overview?' + qs))

beforeEach(() => {
  user = { id: 'u1' }; mayOpen = true; asked = []
  viewsWithNew = [
    { session_id: 'a', path: '/', referrer: 'https://l.instagram.com/', user_agent: UA, country: 'IN', device: 'mobile', created_at: iso(1000) },
    { session_id: 'old', path: '/', referrer: null, user_agent: UA, country: 'IN', device: 'mobile', created_at: iso(8 * 86_400_000) },
  ]
  viewsOld = [{ session_id: 'a', path: '/', referrer: null, user_agent: UA, created_at: iso(1000) }]
  events = [{ session_id: 'a', kind: 'contact', name: 'whatsapp', value: null, created_at: iso(500) }]
})

describe('/api/analytics/overview', () => {
  it('needs a signed-in person who may open the project', async () => {
    user = null
    expect((await get('projectId=p1')).status).toBe(401)
    user = { id: 'u1' }; mayOpen = false
    expect((await get('projectId=p1')).status).toBe(404)
  })

  it('works out this period against the one before it', async () => {
    const body = await (await get('projectId=p1&days=7')).json()
    expect(body.summary.sessions).toEqual({ value: 1, previous: 1, change: 0 })
    expect(body.summary.sources).toEqual([{ label: 'Instagram', count: 1 }])
    expect(body.summary.contact.whatsapp).toBe(1)
    expect(body.eventsAvailable).toBe(true)
  })

  it('still answers before the migration has been run: no new columns, no events table', async () => {
    viewsWithNew = null; events = null
    const body = await (await get('projectId=p1')).json()
    expect(body.eventsAvailable).toBe(false)
    expect(body.summary.sessions.value).toBe(1)
    expect(body.summary.hasEvents).toBe(false)
    expect(asked).toContain('page_views:old')
  })

  it('only accepts the ranges on offer', async () => {
    expect((await (await get('projectId=p1&days=9999')).json()).days).toBe(7)
    expect((await (await get('projectId=p1&days=30')).json()).days).toBe(30)
  })
})
