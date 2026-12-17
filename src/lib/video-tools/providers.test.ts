import { describe, expect, it } from 'vitest'
import { checkKey, checkVideo, looksLikeModel, providerOfUrl, startVideo } from './providers'

const reply = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const seen: { url: string; init?: RequestInit }[] = []
const fake = (...answers: Response[]) => { const q = [...answers]; seen.length = 0; return (async (url: string | URL | Request, init?: RequestInit) => { seen.push({ url: String(url), init }); return q.shift() ?? reply(500, {}) }) as typeof fetch }

describe('video services', () => {
  it('knows a saved key by its address', () => {
    expect(providerOfUrl('https://api.replicate.com/')?.id).toBe('replicate')
    expect(providerOfUrl('https://queue.fal.run/')?.id).toBe('fal')
    expect(providerOfUrl('https://mcp.example.com/mcp')).toBeNull()
  })
  it('only accepts model names of the right shape', () => {
    expect(looksLikeModel('replicate', 'minimax/video-01')).toBe(true)
    expect(looksLikeModel('replicate', 'x/../../etc')).toBe(false)
    expect(looksLikeModel('replicate', 'http://evil.example.com/a')).toBe(false)
    expect(looksLikeModel('luma', 'ray-2')).toBe(true)
    expect(looksLikeModel('luma', 'a/b')).toBe(false)
  })

  it('Replicate: sends the command with the key, then reads the finished video', async () => {
    const f = fake(reply(201, { id: 'abc123xyz', status: 'starting' }))
    expect(await startVideo('replicate', 'r8_key', 'minimax/video-01', 'a bakery oven at dawn', f)).toEqual({ handle: 'abc123xyz' })
    expect(seen[0].url).toBe('https://api.replicate.com/v1/models/minimax/video-01/predictions')
    expect((seen[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer r8_key')
    expect(JSON.parse(String(seen[0].init?.body))).toEqual({ input: { prompt: 'a bakery oven at dawn' } })
    expect(await checkVideo('replicate', 'k', 'abc123xyz', fake(reply(200, { status: 'processing' })))).toEqual({ state: 'running' })
    expect(await checkVideo('replicate', 'k', 'abc123xyz', fake(reply(200, { status: 'succeeded', output: ['https://replicate.delivery/a/out.mp4'] })))).toEqual({ state: 'done', url: 'https://replicate.delivery/a/out.mp4' })
    expect(await checkVideo('replicate', 'k', 'abc123xyz', fake(reply(200, { status: 'failed', error: 'NSFW content detected' })))).toEqual({ state: 'failed', reason: 'NSFW content detected' })
  })
  it('Replicate: refuses a job id that is not an id', async () => {
    expect(await checkVideo('replicate', 'k', '../../account', fake())).toEqual({ state: 'failed', reason: 'That job is not valid.' })
  })

  it('fal: follows only fal addresses, and reads the video from the result', async () => {
    const ok = reply(200, { request_id: 'r1', status_url: 'https://queue.fal.run/fal-ai/minimax/requests/r1/status', response_url: 'https://queue.fal.run/fal-ai/minimax/requests/r1' })
    const started = await startVideo('fal', 'id:secret', 'fal-ai/minimax/video-01', 'hello', fake(ok)) as { handle: string }
    expect(seen[0].url).toBe('https://queue.fal.run/fal-ai/minimax/video-01')
    expect((seen[0].init?.headers as Record<string, string>).Authorization).toBe('Key id:secret')
    expect(await checkVideo('fal', 'k', started.handle, fake(reply(200, { status: 'IN_PROGRESS' })))).toEqual({ state: 'running' })
    expect(await checkVideo('fal', 'k', started.handle, fake(reply(200, { status: 'COMPLETED' }), reply(200, { video: { url: 'https://v3.fal.media/files/x.mp4' } })))).toEqual({ state: 'done', url: 'https://v3.fal.media/files/x.mp4' })
    const evil = JSON.stringify({ s: 'https://169.254.169.254/latest', r: 'https://queue.fal.run/x' })
    expect(await checkVideo('fal', 'k', evil, fake())).toEqual({ state: 'failed', reason: 'That job is not valid.' })
    const evilStart = reply(200, { status_url: 'https://evil.example.com/s', response_url: 'https://evil.example.com/r' })
    expect('error' in (await startVideo('fal', 'k', 'fal-ai/minimax/video-01', 'x', fake(evilStart)))).toBe(true)
  })

  it('Luma: starts a generation and reads the finished video', async () => {
    const f = fake(reply(201, { id: '1234abcd-5678', state: 'queued' }))
    expect(await startVideo('luma', 'luma-key', 'ray-2', 'x', f)).toEqual({ handle: '1234abcd-5678' })
    expect(JSON.parse(String(seen[0].init?.body))).toEqual({ prompt: 'x', model: 'ray-2' })
    expect(await checkVideo('luma', 'k', '1234abcd-5678', fake(reply(200, { state: 'completed', assets: { video: 'https://storage.cdn-luma.com/v.mp4' } })))).toEqual({ state: 'done', url: 'https://storage.cdn-luma.com/v.mp4' })
  })

  it('says plainly when the key is refused or the account is empty', async () => {
    expect(await startVideo('replicate', 'bad', 'minimax/video-01', 'x', fake(reply(401, { detail: 'Invalid token' })))).toEqual({ error: 'The service refused the key. Check it and save it again.' })
    expect(await startVideo('luma', 'k', 'ray-2', 'x', fake(reply(402, {})))).toEqual({ error: 'The service says the account has no credit left.' })
  })
  it('keeps waiting when the service cannot be reached for a moment', async () => {
    const down = (async () => { throw new Error('network') }) as unknown as typeof fetch
    expect(await checkVideo('luma', 'k', '1234abcd-5678', down)).toEqual({ state: 'running' })
    expect(await checkKey('replicate', 'k', fake(reply(200, {})))).toBe('yes')
    expect(await checkKey('replicate', 'k', fake(reply(401, {})))).toBe('no')
    expect(await checkKey('fal', 'k', fake())).toBe('unchecked')
  })
})
