import { describe, expect, it } from 'vitest'
import { fitTo, hashtagsIn, lengthOf, openLink, problemsWith } from './networks'
import { plainDraft, weekIdeas, writeDrafts } from './draft'

const model = (reply: string) => async () => ({ text: reply, inputTokens: 1, outputTokens: 1 })

describe('what each network accepts', () => {
  it('counts a link as 23 characters on X, whatever its length', () => {
    expect(lengthOf('x', 'Look https://example.com/a/very/long/path/that/goes/on/and/on/and/on')).toBe(5 + 23)
    expect(lengthOf('linkedin', 'Look https://example.com/a/very/long/path')).toBe('Look https://example.com/a/very/long/path'.length)
  })
  it('says what is wrong with a post, in plain words', () => {
    expect(problemsWith('x', { text: 'a'.repeat(300) })[0]).toMatch(/20 characters too long for X/)
    expect(problemsWith('instagram', { text: 'Fresh bread #bakery' })).toContain('Instagram needs a picture or video. Add one.')
    expect(problemsWith('instagram', { text: 'Fresh bread #bakery', media: 'https://x.example.com/a.jpg' })).toEqual([])
    expect(problemsWith('reddit', { text: 'Honest question' })).toContain('Reddit needs a title.')
    expect(problemsWith('reddit', { text: 'Honest question', title: 'Is this normal?' })).toEqual([])
    expect(problemsWith('x', { text: 'Hi #a1 #b2 #c3' })[0]).toMatch(/hashtags/)
    expect(problemsWith('linkedin', { text: '  ' })).toContain('Write something first.')
  })
  it('finds hashtags', () => { expect(hashtagsIn('Fresh #bread and #chai_time, not a#b')).toEqual(['#bread', '#chai_time']) })
  it('cuts a long text at a word end so it fits', () => {
    const out = fitTo('x', 'word '.repeat(100))
    expect(lengthOf('x', out)).toBeLessThanOrEqual(280)
    expect(out.endsWith('…')).toBe(true)
    expect(fitTo('x', 'Short one')).toBe('Short one')
  })
  it('builds the address that opens each network with the post ready, and only with https links', () => {
    const post = { text: 'Fresh bread at 6 am', title: 'Fresh bread' }
    expect(openLink('x', post, 'https://shop.example.com')).toBe('https://x.com/intent/post?text=Fresh%20bread%20at%206%20am&url=https%3A%2F%2Fshop.example.com')
    expect(openLink('linkedin', post, 'https://shop.example.com')).toContain('shareActive=true&text=Fresh%20bread%20at%206%20am%0A%0Ahttps%3A%2F%2Fshop.example.com')
    expect(openLink('facebook', post, 'https://shop.example.com')).toBe('https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fshop.example.com')
    expect(openLink('reddit', post)).toContain('title=Fresh%20bread&text=Fresh%20bread%20at%206%20am')
    expect(openLink('instagram', post)).toBeNull()
    expect(openLink('x', post, 'javascript:alert(1)')).toBe('https://x.com/intent/post?text=Fresh%20bread%20at%206%20am')
    expect(openLink('x', post, 'http://insecure.example.com')).not.toContain('insecure')
  })
})

describe('writing the posts', () => {
  const ctx = 'Name: Spoke and Chain\nAsked for: bicycle repair shop in Baner'
  it('uses what the writer returns, fitted to each network, with a title for Reddit', async () => {
    const reply = JSON.stringify({ x: { text: 'We fix bikes on Sundays too. ' + 'y'.repeat(400) }, reddit: { title: 'A bike shop owner here', text: 'Happy to answer questions about repairs.' }, linkedin: { text: 'Why we write down every repair.' } })
    const d = await writeDrafts(ctx, 'Spoke and Chain', 'bicycle repair shop', 'Sunday opening', ['x', 'reddit', 'linkedin'], model(reply))
    expect(lengthOf('x', d.x!.text)).toBeLessThanOrEqual(280)
    expect(d.reddit).toEqual({ title: 'A bike shop owner here', text: 'Happy to answer questions about repairs.' })
    expect(d.linkedin!.text).toBe('Why we write down every repair.')
  })
  it('fills in a plain draft for any network the writer left out or got wrong, so there is always something to edit', async () => {
    const d = await writeDrafts(ctx, 'Spoke and Chain', 'bicycle repair shop', 'Sunday opening', ['facebook', 'reddit'], model('not json at all'))
    expect(d.facebook!.text).toContain('Spoke and Chain')
    expect(d.reddit!.title).toBeTruthy()
    const none = await writeDrafts(ctx, 'Spoke and Chain', '', '', ['x', 'instagram'], null)
    expect(Object.keys(none).sort()).toEqual(['instagram', 'x'])
  })
  it('survives a writer that fails', async () => {
    const boom = async () => { throw new Error('busy') }
    const d = await writeDrafts(ctx, 'Spoke and Chain', '', 'x', ['linkedin'], boom as never)
    expect(d.linkedin!.text.length).toBeGreaterThan(10)
  })
  it('never makes a plain draft that breaks a limit', () => {
    for (const n of ['linkedin', 'x', 'facebook', 'instagram', 'reddit'] as const) {
      const p = plainDraft(n, 'N'.repeat(500), 'about '.repeat(100), 'goal '.repeat(100))
      expect(problemsWith(n, { ...p, media: 'https://x.example.com/a.jpg' }), n).toEqual([])
    }
  })
  it('plans a week: seven ideas from the writer, or a safe plan when it fails', async () => {
    const ideas = Array.from({ length: 7 }, (_, i) => ({ day: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i], network: 'instagram', idea: 'A photo of the workshop ' + i }))
    expect(await weekIdeas(ctx, 'Spoke', model(JSON.stringify(ideas)))).toHaveLength(7)
    const fallback = await weekIdeas(ctx, 'Spoke', model('nope'))
    expect(fallback).toHaveLength(7)
    expect(fallback.every(i => ['linkedin', 'x', 'facebook', 'instagram', 'reddit'].includes(i.network))).toBe(true)
  })
})
