import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from './route'

const send = (body: unknown, secret = 's3cret') => POST(new NextRequest('http://x/api/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': secret }, body: JSON.stringify(body) }))
const message = (text: string, type = 'private') => ({ message: { text, chat: { id: 7, type } } })
const on = () => { vi.stubEnv('TELEGRAM_BOT_TOKEN', 't'); vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 's3cret') }
const sent = () => { const calls: string[] = []; vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { calls.push(JSON.parse(String(init.body)).text); return new Response('{}') }); return calls }

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('telegram', () => {
  it('is not there until it is set up, and refuses a wrong secret', async () => {
    expect((await send(message('a salon booking app'))).status).toBe(404)
    on()
    const calls = sent()
    expect((await send(message('a salon booking app'), 'nope')).status).toBe(403)
    expect(calls).toEqual([])
  })

  it('answers an idea with a link and a short word with a question', async () => {
    on()
    const calls = sent()
    await send(message('a salon booking app & price list'))
    await send(message('/start'))
    await send(message('a salon booking app', 'group'))
    expect(calls).toHaveLength(2)
    expect(calls[0]).toContain('/build-this?idea=a%20salon%20booking%20app%20%26%20price%20list')
    expect(calls[1]).toContain('Tell me')
  })
})
