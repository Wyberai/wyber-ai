import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import { NextRequest } from 'next/server'
import { POST } from './route'

const send = (body: string, at = Math.floor(Date.now() / 1000), secret = 's') => POST(new NextRequest('https://x.test/api/slack', {
  method: 'POST', body,
  headers: { 'x-slack-request-timestamp': String(at), 'x-slack-signature': `v0=${createHmac('sha256', secret).update(`v0:${at}:${body}`).digest('hex')}` },
}))

afterEach(() => vi.unstubAllEnvs())

describe('the Slack command', () => {
  it('is off until the secret is set, and refuses unsigned or old requests', async () => {
    expect((await send('text=hi')).status).toBe(404)
    vi.stubEnv('SLACK_SIGNING_SECRET', 's')
    expect((await send('text=hi', undefined, 'other')).status).toBe(403)
    expect((await send('text=hi', 1000)).status).toBe(403)
  })
  it('answers only the sender with a link', async () => {
    vi.stubEnv('SLACK_SIGNING_SECRET', 's')
    const reply = await (await send(new URLSearchParams({ text: 'a booking page for my salon' }).toString())).json()
    expect(reply.response_type).toBe('ephemeral')
    expect(reply.text).toContain('/build-this?idea=a%20booking%20page')
  })
})
