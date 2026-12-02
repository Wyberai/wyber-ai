import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// Deleting a project also removes the pictures its import put in storage, and only for the person who owns it.

let owns = true
const removed: string[][] = []
const listed: string[] = []
vi.mock('@/lib/cloud-teardown', () => ({ tearDownCloudDatabases: async () => new Set() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: owns ? { id: 'p1' } : null }) }) }) }),
      delete: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }),
    }),
  }),
  createAdminClient: async () => ({
    storage: {
      from: () => ({
        list: async (folder: string) => { listed.push(folder); return { data: [{ name: 'imported-aaa.png' }, { name: 'ai-image.png' }] } },
        remove: async (paths: string[]) => { removed.push(paths); return {} },
      }),
    },
  }),
}))

const del = async () => {
  const { DELETE } = await import('@/app/api/projects/route')
  return DELETE(new NextRequest('https://x.test/api/projects', { method: 'DELETE', body: JSON.stringify({ projectId: 'p1' }) }))
}

beforeEach(() => { owns = true; removed.length = 0; listed.length = 0 })

describe('deleting a project', () => {
  it('removes only the pictures its import added', async () => {
    expect((await del()).status).toBe(200)
    expect(removed).toEqual([['p1/imported-aaa.png']])
  })
  it('touches no pictures when the project is not the person’s own', async () => {
    owns = false
    expect((await del()).status).toBe(200)
    expect(listed).toEqual([])
    expect(removed).toEqual([])
  })
})
