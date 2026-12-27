import { describe, it, expect, vi, afterEach } from 'vitest'
import { picturesNow, makePictures, retryPictures, pictureProgress, onPictures, type Directive } from './preview-pictures'

const list = (n: number): Directive[] => Array.from({ length: n }, (_, i) => ({ token: `t${i}`, prompt: `p${i}`, ratio: '1:1' }))
const tokens = (d: Directive[]) => d.map(x => x.token)
type Body = { directives: Directive[]; cachedOnly?: boolean }

/** A stand-in server: `answer` says what each call returns; every call is recorded. */
function server(answer: (body: Body) => { urls?: string[]; reason?: string } | Promise<never>) {
  const calls: Body[] = []
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as Body
    calls.push(body)
    const a = await answer(body)
    return { ok: true, json: async () => ({ urls: Object.fromEntries((a.urls ?? []).map(t => [t, `https://cdn.test/${t}.png`])), reason: a.reason }) }
  }))
  return calls
}
const settle = () => new Promise(done => setTimeout(done, 0))

describe('preview pictures', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('first looks only for pictures already made', async () => {
    const calls = server(() => ({ urls: ['t0'] }))
    expect(Object.keys(await picturesNow('a', list(2)))).toEqual(['t0'])
    expect(calls).toEqual([expect.objectContaining({ cachedOnly: true })])
  })

  it('makes the rest in up to four groups and announces each arrival', async () => {
    const calls = server(b => ({ urls: tokens(b.directives) }))
    const seen: boolean[] = []
    onPictures('b', arrived => seen.push(arrived))
    makePictures('b', list(7))
    expect(pictureProgress('b', tokens(list(7)))).toMatchObject({ making: 7, missing: 7 })
    await settle()
    expect(calls.map(c => c.directives.length)).toEqual([2, 2, 2, 1])
    expect(seen).toEqual([true, true, true, true])
    expect(pictureProgress('b', tokens(list(7)))).toMatchObject({ making: 0, missing: 0 })
  })

  it('never asks twice for a picture already being made', async () => {
    const calls = server(() => new Promise<never>(() => {}))
    makePictures('c', list(3))
    makePictures('c', list(3))
    await settle()
    expect(calls).toHaveLength(3)
  })

  it('asks again for the unfinished ones', async () => {
    let n = 0
    const calls = server(b => (++n === 1 ? { urls: [b.directives[0].token], reason: 'unfinished' } : { urls: tokens(b.directives) }))
    makePictures('d', [...list(8)])
    await settle()
    expect(calls).toHaveLength(5)
    expect(pictureProgress('d', tokens(list(8))).missing).toBe(0)
  })

  it('leaves failed ones alone until Rebuild is pressed', async () => {
    const calls = server(() => ({ reason: 'busy' }))
    makePictures('e', list(1))
    await settle()
    makePictures('e', list(1))
    expect(calls).toHaveLength(1)
    expect(pictureProgress('e', ['t0'])).toEqual({ making: 0, missing: 1, reason: 'busy' })
    retryPictures('e')
    makePictures('e', list(1))
    await settle()
    expect(calls).toHaveLength(2)
  })
})
