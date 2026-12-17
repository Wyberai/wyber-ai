import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'

const calls = vi.hoisted(() => ({ gcp: [] as unknown[], db: 0 }))
vi.mock('@/lib/google-cloud-sql', () => ({
  createCloudSQLInstance: async (...a: unknown[]) => { calls.gcp.push(a); return { password: 'x' } },
  generateInstanceName: () => 'wyberai-test',
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => { calls.db++; return { auth: { getUser: async () => ({ data: { user: null } }) } } },
  createAdminClient: async () => { calls.db++; return {} },
}))

import { wyberCloudCreationPaused, WYBERCLOUD_PAUSED_MESSAGE } from './wybercloud-pause'
import { POST } from '@/app/api/cloud/create-database/route'

const ask = (headers: Record<string, string> = {}) =>
  POST(new NextRequest('https://x.test/api/cloud/create-database', { method: 'POST', headers, body: JSON.stringify({ projectId: 'p', dbName: 'app_db', dbPassword: 'longenoughpassword1' }) }))

beforeEach(() => { calls.gcp = []; calls.db = 0; delete process.env.NEXT_PUBLIC_WYBERCLOUD_CREATE })
afterEach(() => { delete process.env.NEXT_PUBLIC_WYBERCLOUD_CREATE })

describe('new WyberCloud databases are paused', () => {
  it('is paused unless the switch is exactly "on"', () => {
    expect(wyberCloudCreationPaused()).toBe(true)
    process.env.NEXT_PUBLIC_WYBERCLOUD_CREATE = 'true'
    expect(wyberCloudCreationPaused()).toBe(true)
    process.env.NEXT_PUBLIC_WYBERCLOUD_CREATE = 'on'
    expect(wyberCloudCreationPaused()).toBe(false)
  })

  it('the server refuses before reading anything or asking Google, for anyone', async () => {
    for (const headers of [{}, { 'x-scheduler-user-id': 'u', 'x-scheduler-secret': 's' }]) {
      const res = await ask(headers as Record<string, string>)
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: WYBERCLOUD_PAUSED_MESSAGE, paused: true })
    }
    expect(calls.gcp).toEqual([])
    expect(calls.db).toBe(0)
  })

  it('switched back on, the route behaves as before', async () => {
    process.env.NEXT_PUBLIC_WYBERCLOUD_CREATE = 'on'
    const res = await ask()
    expect(res.status).toBe(401)
    expect(calls.db).toBeGreaterThan(0)
  })

  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')

  it('nothing else in the app can ask Google for a new server', () => {
    const files = (fs.readdirSync('src', { recursive: true }) as string[])
      .map(f => path.join('src', f).replaceAll('\\', '/'))
      .filter(f => /\.tsx?$/.test(f) && !/\.test\./.test(f) && f !== 'src/lib/google-cloud-sql.ts')
    expect(files.filter(f => read(f).includes('createCloudSQLInstance('))).toEqual(['src/app/api/cloud/create-database/route.ts'])
  })

  it('every screen that offered a new database follows the same switch', () => {
    for (const f of ['src/components/cloud/CloudTab.tsx', 'src/components/editor/ChatPanel.tsx', 'src/components/editor/RightPanel.tsx']) {
      expect(read(f), f).toContain('wyberCloudCreationPaused()')
    }
  })

  it('the mobile editor offers databases only through the shared tab that follows the switch', () => {
    const mobile = read('src/components/editor/MobileRightPanel.tsx')
    expect(mobile).toContain('<CloudTab ')
    // its tab description must not promise a free database either
    expect(mobile).toContain('wyberCloudCreationPaused()')
    expect(mobile).not.toContain('/api/cloud/create-database')
  })

  it('looking at and querying existing databases is left alone', () => {
    for (const f of ['src/app/api/cloud/create-database/status/route.ts', 'src/app/api/cloud/databases/route.ts']) {
      expect(read(f), f).not.toContain('wyberCloudCreationPaused')
    }
  })
})
