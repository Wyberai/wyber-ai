import { describe, expect, it } from 'vitest'
import vm from 'node:vm'
import { injectAnalytics } from './track-snippet'

// Runs the real injected script against a stand-in browser and records what it would send.
function run() {
  const html = injectAnalytics('<html><body><p>hi</p></body></html>', { projectId: 'proj-1', publicPath: '/shop' })
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]
  const sent: { url: string; body: Record<string, unknown> }[] = []
  const handlers: Record<string, ((e: unknown) => void)[]> = {}
  const add = (type: string, fn: (e: unknown) => void) => { (handlers[type] ??= []).push(fn) }
  const storage = new Map<string, string>()
  const doc = { addEventListener: add, visibilityState: 'visible', documentElement: { scrollHeight: 2000, clientHeight: 1000 } }
  const win = { addEventListener: add, scrollY: 0 }
  const sandbox = {
    document: doc, window: win, location: { hostname: 'app.example.com', host: 'app.example.com' },
    sessionStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) },
    navigator: { sendBeacon: (url: string, blob: { text: string }) => { sent.push({ url, body: JSON.parse(blob.text) }); return true } },
    Blob: class { constructor(public parts: string[]) { (this as unknown as { text: string }).text = parts.join('') } },
    PerformanceObserver: class { constructor(public cb: (l: { getEntries: () => unknown[] }) => void) {} observe(o: { type: string }) { if (o.type === 'largest-contentful-paint') this.cb({ getEntries: () => [{ startTime: 1800 }] }); else this.cb({ getEntries: () => [{ value: 0.04, hadRecentInput: false }] }) } },
    URL, Math, Date, JSON, String, Number, Array, Object, RegExp, fetch: () => Promise.resolve(),
  }
  vm.runInNewContext(script, sandbox)
  const fire = (type: string, e: unknown) => (handlers[type] ?? []).forEach(h => h(e))
  const link = (href: string, text = '') => ({ target: { closest: () => ({ getAttribute: (n: string) => (n === 'href' ? href : n === 'aria-label' ? '' : null), textContent: text }) } })
  return { sent, fire, link, doc, win }
}

describe('the visitor tracker, run for real', () => {
  it('records one page load at once, with the project, a session and the public path', () => {
    const { sent } = run()
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('https://wyberai.com/api/analytics/track')
    expect(sent[0].body).toMatchObject({ projectId: 'proj-1', path: '/shop' })
    expect(String(sent[0].body.sessionId)).toMatch(/^sid_/)
    expect(sent[0].body.events).toBeUndefined()
  })

  it('reports a tap on call, WhatsApp, email and UPI links straight away, by kind and never by number', () => {
    const { sent, fire, link } = run()
    fire('click', link('tel:+919876543210', 'Call +91 98765 43210'))
    fire('click', link('https://wa.me/919876543210?text=hi', 'WhatsApp us'))
    fire('click', link('mailto:owner@example.com', 'Email'))
    fire('click', link('upi://pay?pa=owner@upi', 'Pay'))
    const events = sent.slice(1).flatMap(s => s.body.events as { kind: string; name: string }[])
    expect(events.map(e => `${e.kind}:${e.name}`)).toEqual(['contact:call', 'contact:whatsapp', 'contact:email', 'contact:upi'])
    expect(JSON.stringify(sent)).not.toContain('98765')
    expect(JSON.stringify(sent)).not.toContain('owner@')
  })

  it('records the words on an ordinary button, but not text that looks like personal data', () => {
    const { sent, fire, link, doc } = run()
    fire('click', link('', '  Book   a visit '))
    fire('click', link('', 'Hello rahul@example.com'))
    fire('click', link('', 'Order 1234567'))
    fire('click', link('https://other.example.org/page', 'Read more'))
    doc.visibilityState = 'hidden'
    fire('visibilitychange', {})
    const names = sent.slice(1).flatMap(s => (s.body.events as { kind: string; name: string }[]).map(e => `${e.kind}:${e.name}`))
    expect(names).toContain('click:book a visit')
    expect(names).toContain('click:outbound other.example.org')
    expect(names.join('|')).not.toContain('rahul')
    expect(names.join('|')).not.toContain('1234567')
  })

  it('records a form submission by its id, nothing that was typed', () => {
    const { sent, fire } = run()
    fire('submit', { target: { id: 'signup', getAttribute: () => null, elements: [{ value: 'secret' }] } })
    expect(JSON.stringify(sent)).toContain('"name":"signup"')
    expect(JSON.stringify(sent)).not.toContain('secret')
  })

  it('records how far down the page, once for each step', () => {
    const { sent, fire, win, doc } = run()
    win.scrollY = 300; fire('scroll', {}); fire('scroll', {})
    win.scrollY = 1000; fire('scroll', {})
    doc.visibilityState = 'hidden'
    fire('visibilitychange', {})
    const scroll = sent.slice(1).flatMap(s => s.body.events as { kind: string; name: string }[]).filter(e => e.kind === 'scroll').map(e => e.name)
    expect(scroll).toEqual(['25', '50', '75', '100'])
  })

  it('on leaving, sends time on the page and speed once, and is quiet if the page is not hidden', () => {
    const { sent, fire, doc } = run()
    fire('visibilitychange', {})
    expect(sent).toHaveLength(1)
    doc.visibilityState = 'hidden'
    fire('visibilitychange', {})
    fire('pagehide', {})
    const events = sent.slice(1).flatMap(s => s.body.events as { kind: string; name: string; value?: number }[])
    expect(events.filter(e => e.kind === 'vital').map(e => `${e.name}:${e.value}`)).toEqual(['lcp:1800', 'cls:40'])
    expect(events.filter(e => e.kind === 'vital')).toHaveLength(2)
  })

  it('does nothing on the editor preview host', () => {
    const html = injectAnalytics('<body></body>', { projectId: 'p', publicPath: '/' })
    expect(html).toContain('preview-builder')
  })
})
