import { describe, it, expect, afterEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy } from '@/proxy'
import { OWNER_COOKIE, ownerToken } from './owner-preview'

const ask = (path: string, cookie?: string) =>
  proxy(new NextRequest(`https://wyberai.com${path}`, { headers: { host: 'wyberai.com', ...(cookie ? { cookie: `${OWNER_COOKIE}=${cookie}` } : {}) } }))

describe('the inventory demo', () => {
  afterEach(() => { vi.unstubAllEnvs() })

  it('is not found for the public, pages and API alike', async () => {
    vi.stubEnv('OWNER_PREVIEW_KEY', 'k')
    for (const p of ['/app/inventory', '/app/inventory/alerts', '/api/inventory/materials', '/App/Inventory']) {
      expect((await ask(p)).status, p).toBe(404)
      expect((await ask(p, 'wrong')).status, p).toBe(404)
    }
  })

  it('still opens on the owner\'s unlocked browser', async () => {
    vi.stubEnv('OWNER_PREVIEW_KEY', 'k')
    expect((await ask('/app/inventory', await ownerToken())).status).toBe(200)
  })

  it('leaves other published apps alone', async () => {
    expect((await ask('/app/inventory-tracker')).status).toBe(200)
    expect((await ask('/app/my-shop')).status).toBe(200)
  })
})
