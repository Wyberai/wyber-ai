import { describe, it, expect, afterEach } from 'vitest'
import { transform } from 'esbuild'
import { AUTH_TSX, authTsx, demoSkipOn } from './templates-pages'

const before = process.env.SAAS_DEMO_SKIP
afterEach(() => { if (before === undefined) delete process.env.SAAS_DEMO_SKIP; else process.env.SAAS_DEMO_SKIP = before })

// The keys a real sign-up puts into the state, read from the template itself, so the demo workspace can never drift from it.
const keysOf = (block: string) => [...block.matchAll(/(?:^|[\s,{])(account|signedIn|consentAt|workspace|role|members|checklistDismissed)\s*:/g)].map(m => m[1]).sort()

describe('the one-click demo on the SaaS sign-in page', () => {
  it('is off unless set to exactly "on", and then the page is exactly what it was', () => {
    delete process.env.SAAS_DEMO_SKIP
    expect(demoSkipOn()).toBe(false)
    expect(authTsx()).toBe(AUTH_TSX)
    process.env.SAAS_DEMO_SKIP = 'true'
    expect(demoSkipOn()).toBe(false)
    expect(authTsx()).toBe(AUTH_TSX)
    expect(authTsx(false)).toBe(AUTH_TSX)
  })
  it('when on, adds the button and its handler and leaves no marker behind', () => {
    const on = authTsx(true)
    expect(on).toContain('Explore the demo with sample data')
    expect(on).toContain('const exploreDemo = async () => {')
    expect(on).toContain('onClick={exploreDemo}')
    expect(on).not.toContain('DEMO_SKIP_HANDLER')
    expect(on).not.toContain('DEMO_SKIP_BUTTON')
    expect(on.length).toBeGreaterThan(AUTH_TSX.length)
  })
  it('both versions are valid TSX', async () => {
    await expect(transform(AUTH_TSX, { loader: 'tsx' })).resolves.toBeTruthy()
    await expect(transform(authTsx(true), { loader: 'tsx' })).resolves.toBeTruthy()
  })
  it('the demo workspace has the same shape as one made by signing up, and is honest that it stays in the browser', () => {
    const on = authTsx(true)
    const demo = on.slice(on.indexOf('const exploreDemo'), on.indexOf('const submitUp'))
    const real = on.slice(on.indexOf('const submitUp'), on.indexOf('const submitIn'))
    expect(keysOf(demo)).toEqual(keysOf(real))
    expect(demo).toContain("role: 'owner'")
    expect(on).toContain('nothing is sent anywhere')
    expect(on).toContain('in this browser only')
    expect(demo).not.toMatch(/fetch\(|XMLHttpRequest|localStorage\.setItem\(['"][^'"]*token/i)
  })
  it('the renderer writes the page through authTsx, so the switch really controls new builds', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('src/lib/saas-spec/render.ts', 'utf8')).toContain("'src/saas/AuthPage.tsx': authTsx(),")
  })
})
