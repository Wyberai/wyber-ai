import { describe, it, expect } from 'vitest'
import { businessReadiness } from './business-ready'
import { browserRun, mayRequest, RISKY, type Browse, type ViewReport } from './browser-run'
import { runAction } from './run'
import type { ActionContext } from './types'

const ctx = (files: Record<string, string>, extra: Partial<ActionContext> = {}): ActionContext => ({ name: 'Shop', files, publishedUrl: 'https://wyberai.com/app/shop', ...extra })
const ids = (r: { findings: { id: string }[] }) => r.findings.map(f => f.id)
const goodPage = {
  'index.html': '<title>Rane Rice Traders, Bidar</title><meta name="description" content="Rice by the bag">',
  'src/App.tsx': '<a href="tel:+919845012345">Call</a><footer>Privacy policy</footer>',
}

describe('ready for customers', () => {
  it('passes a plain business page', () => {
    const r = businessReadiness(ctx(goodPage))
    expect(r.findings).toEqual([])
    expect(r.summary).toContain('Nothing in the files stops a customer')
  })
  it('says so when it is not published', () => {
    expect(ids(businessReadiness(ctx(goodPage, { publishedUrl: null })))).toContain('not-published')
  })
  it('blocks a shop with no refund terms and no payment connection', () => {
    const r = businessReadiness(ctx({ ...goodPage, 'src/Shop.tsx': 'const p = [{ name: "Rice", price: 499 }]; <button>Buy now</button>' }))
    expect(ids(r)).toEqual(expect.arrayContaining(['no-refund-terms', 'cannot-pay']))
    expect(r.summary).toContain('Not ready')
    expect(r.markdown).toContain('Blocked: People can pay')
  })
  it('does not ask a non-shop for payments or refunds', () => {
    const r = businessReadiness(ctx(goodPage))
    expect(r.markdown).not.toContain('People can pay')
  })
  it('flags made-up contact details', () => {
    expect(ids(businessReadiness(ctx({ ...goodPage, 'src/C.tsx': 'email us: hello@example.com' })))).toContain('placeholder-contact')
  })
  it('flags entries that never reach the owner', () => {
    expect(ids(businessReadiness(ctx({ ...goodPage, 'src/F.tsx': 'const [rows, setRows] = useState([]); <form><input name="n" /></form>' })))).toContain('records-lost')
  })
})

const view = (over: Partial<ViewReport> = {}): ViewReport => ({ width: 390, textLength: 500, scrollWidth: 390, errors: [], clicked: 3, broke: [], ...over })
const browser = (over: (w: number) => Partial<ViewReport> = () => ({})): Browse => async (_h, w) => view({ width: w, scrollWidth: w, ...over(w) })

describe('run in a real browser', () => {
  const published = ctx({}, { publishedHtml: '<html></html>' })
  it('passes a page that holds up', async () => {
    const r = await browserRun(published, browser())
    expect(r.findings).toEqual([])
  })
  it('reports errors, a blank screen, sideways scrolling and a breaking button', async () => {
    const r = await browserRun(published, browser(w => w === 390 ? { textLength: 0, scrollWidth: 900, errors: ['boom'], broke: [{ label: 'Menu', problem: 'x is undefined' }] } : {}))
    expect(ids(r)).toEqual(expect.arrayContaining(['script-errors', 'blank-page', 'wider-than-phone', 'button-breaks']))
  })
  it('needs a published page, and costs nothing when there is none', async () => {
    await expect(browserRun(ctx({}), browser())).rejects.toThrow(/Publish/)
    await expect(runAction('browser-run', ctx({}, { publishedUrl: null }), {})).rejects.toThrow(/Publish/)
  })
  it('lets the page reach public sites only', () => {
    for (const u of ['https://fonts.googleapis.com/x', 'data:text/plain,a']) expect(mayRequest(u)).toBe(true)
    for (const u of ['http://example.com', 'https://localhost/x', 'https://127.0.0.1/', 'https://169.254.169.254/', 'https://intranet/x', 'https://wyberai.com/api/credits', 'file:///etc/passwd', 'https://[::1]/']) expect(mayRequest(u)).toBe(false)
  })
  it('never presses buttons that spend, send or delete', () => {
    for (const l of ['Delete account', 'Buy now', 'Pay ₹499', 'Send message', 'Sign out', 'Place order']) expect(RISKY.test(l)).toBe(true)
    for (const l of ['Menu', 'Next', 'Appointments', 'Show details']) expect(RISKY.test(l)).toBe(false)
  })
})
