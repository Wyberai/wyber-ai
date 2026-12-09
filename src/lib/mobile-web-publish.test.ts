import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { MOBILE_WEB_OFF, mobileWebPage, mobileWebPublishEnabled } from './mobile-web-publish'
import { MOBILE_DEMOS } from './mobile-spec/demo'
import { planMobile, renderMobileApp } from './mobile-spec'

const before = process.env.MOBILE_WEB_PUBLISH
afterEach(() => { if (before === undefined) delete process.env.MOBILE_WEB_PUBLISH; else process.env.MOBILE_WEB_PUBLISH = before })

describe('the hosted web version of a phone app', () => {
  it('is off unless exactly "on", and the message then says where phone apps go', () => {
    delete process.env.MOBILE_WEB_PUBLISH
    expect(mobileWebPublishEnabled()).toBe(false)
    process.env.MOBILE_WEB_PUBLISH = 'true'
    expect(mobileWebPublishEnabled()).toBe(false)
    process.env.MOBILE_WEB_PUBLISH = 'on'
    expect(mobileWebPublishEnabled()).toBe(true)
    expect(MOBILE_WEB_OFF).toContain('Expo')
  })
  it('builds the page from the editor’s own bundler: full screen, the app’s name on the tab, nothing phone-shaped', async () => {
    const asked: string[] = []
    const bundle = async (req: Request) => { asked.push(await req.text()); return new Response(JSON.stringify({ js: 'export default 1' })) }
    const r = await mobileWebPage({ 'App.tsx': { content: 'export default function App(){return null}' }, 'empty.ts': '' }, 'Clinic <Visits>', bundle as never)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.html).toContain('<title>Clinic &#60;Visits&#62;</title>')
    expect(r.html).not.toContain('<Visits>')
    expect(r.html).toMatch(/"platform":"android"/)
    expect(r.html).toMatch(/"top":0,"bottom":0/)
    expect(Object.keys(JSON.parse(asked[0]).files)).toEqual(['App.tsx'])
  })
  it('says plainly when there is nothing to publish or the page cannot be built', async () => {
    expect((await mobileWebPage({}, 'x', (async () => new Response('{}')) as never))).toMatchObject({ ok: false, error: expect.stringContaining('no app') })
    expect((await mobileWebPage({ 'App.tsx': 'x' }, 'x', (async () => new Response(JSON.stringify({ error: 'syntax error in App.tsx' }), { status: 422 })) as never))).toMatchObject({ ok: false, error: expect.stringContaining('syntax error') })
    expect((await mobileWebPage({ 'App.tsx': 'x' }, 'x', (async () => { throw new Error('boom') }) as never))).toMatchObject({ ok: false })
  })
  it('works end to end with a real structured phone app and the real bundler', async () => {
    const d = MOBILE_DEMOS[0]
    const files = renderMobileApp(planMobile(d.prompt, { seed: d.seed }), d.model).files
    const { POST } = await import('@/app/api/rn-web-bundle/route')
    const r = await mobileWebPage(files, d.model.appName, POST as never)
    expect(r.ok, JSON.stringify(r)).toBe(true)
    if (!r.ok) return
    expect(r.html.length).toBeGreaterThan(5000)
    expect(r.html).toContain(`<title>${d.model.appName.replace(/&/g, '&#38;')}</title>`.replace('&#38;', '&'))
    expect(r.html).toContain('react-native-web')
  }, 60000)
  it('the publish route sends phone apps down this path, never the Vite build, and skips the web smoke test for them', () => {
    const src = readFileSync('src/app/api/publish/route.ts', 'utf8')
    expect(src).toContain("const mobileWeb = project.project_type === 'mobile'")
    expect(src).toContain('if (mobileWeb && !mobileWebPublishEnabled())')
    expect(src).toContain('mobileWeb ? { ok: true } : await runSmokeTest')
    expect(src.indexOf('if (mobileWeb) {')).toBeLessThan(src.indexOf('preview-builder.wyberai.com'))
  })
})
