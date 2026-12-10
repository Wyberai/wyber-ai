import { describe, it, expect } from 'vitest'
import { runExitReturn } from '../../../scripts/journey-exit-return.mjs'
import { site } from './stand-in-site'

const run = (s: ReturnType<typeof site>) => runExitReturn({ base: 'https://site.test', cookie: 'c=1', projectId: 'p1', fetchImpl: s.fetchImpl })

describe('journey 5, exit and return', () => {
  it('passes against a site that behaves, and leaves the scratch table empty', async () => {
    const s = site()
    const out = await run(s)
    expect(out.status).toBe('PASS')
    expect(out.note).toMatch(/restored records match/)
    expect(s.rows()).toEqual([])
  })
  it('fails when a second restore overwrites what was there', async () => {
    const out = await run(site({ unguarded: true }))
    expect(out.status).toBe('FAIL')
    expect(out.note).toMatch(/safe:/)
  })
  it('fails when the app download is not a ZIP', async () => {
    const out = await run(site({ zip: 'html' }))
    expect(out.status).toBe('FAIL')
    expect(out.note).toMatch(/not a ZIP/)
  })
  it('says it was not run, rather than passing, when the test project is not connected', async () => {
    const out = await run(site({ blocked: 409 }))
    expect(out.status).toBe('SKIP')
    expect(out.note).toMatch(/Connect button/)
  })
})
