// Found by trying made-up keys on the real services (8 Dec): a wrong key must be called wrong, and never saved.
import { describe, expect, it } from 'vitest'
import { listModels } from './own-model'
import { testService } from './integrations/test-connection'
import { SERVICES } from './integrations/catalog'

const answers = (map: (url: string) => Response) => (async (url: string | URL) => map(String(url))) as unknown as typeof fetch

describe('a wrong key', () => {
  it('is refused for OpenRouter, whose model list is open to anyone', async () => {
    const http = answers(url => (url.endsWith('/key') ? new Response('{}', { status: 401 }) : Response.json({ data: [{ id: 'a/b' }] })))
    expect((await listModels({ provider: 'openrouter', key: 'sk-or-wrong' }, http)).status).toBe('no')
    const good = answers(() => Response.json({ data: [{ id: 'a/b' }] }))
    expect((await listModels({ provider: 'openrouter', key: 'sk-or-right' }, good)).status).toBe('yes')
  })
  it('is refused for Resend, which answers 400 rather than 401', async () => {
    const resend = SERVICES.find(s => s.id === 'resend')!
    const refused = answers(() => new Response('{"statusCode":400,"message":"API key is invalid"}', { status: 400 }))
    expect((await testService(resend, { RESEND_API_KEY: 'x' }, refused)).status).toBe('no')
    const odd = answers(() => new Response('{"message":"bad request"}', { status: 400 }))
    expect((await testService(resend, { RESEND_API_KEY: 'x' }, odd)).status).toBe('unknown')
  })
})
