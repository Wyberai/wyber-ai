// @vitest-environment node
// A fake Stripe and a fake Razorpay, so we can see what a visitor gets when the provider works and when it does not, without anyone's keys.
// The real gateway code (handleAppFunction, handleWebhook) and the real app-side buy() run in a real browser inside the sealed frame published apps use.
// Only the provider is pretended. Skipped unless LOCAL_CHROME_PATH points at Chrome.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { build } from 'esbuild'
import { createHmac } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type Server } from 'node:http'
import type { Browser, Frame, Page } from 'puppeteer-core'
import { PUBLISHED_APP_SANDBOX, injectStorageShim } from '../published-app-sandbox'
import { clientSource } from './client-file'
import { configFileContent, parseCheckout } from './config'
import { handleAppFunction, handleWebhook, type Ctx } from './handler'
import type { Fetcher } from './providers'
import type { AppFnStore, NewOrderRow, OrderRow, ProjectRow } from './store'

const chrome = process.env.LOCAL_CHROME_PATH
const PID_S = '11111111-1111-4111-8111-111111111111'
const PID_R = '33333333-3333-4333-8333-333333333333'
const OWNER = 'owner-1'
const SECRETS: Record<string, string> = {
  PAY_STRIPE_SECRET_KEY: 'fake-stripe-secret-not-a-key', PAY_STRIPE_WEBHOOK_SECRET: 'fake-stripe-webhook-not-a-key',
  PAY_RAZORPAY_KEY_ID: 'fake-razorpay-id-not-a-key', PAY_RAZORPAY_KEY_SECRET: 'fake-razorpay-secret-not-a-key', PAY_RAZORPAY_WEBHOOK_SECRET: 'fake-razorpay-webhook-not-a-key',
}
const files = (cfg: unknown) => { const r = parseCheckout(cfg); if (!r.ok) throw new Error(r.error); return { 'app-functions.json': { content: configFileContent(r.checkout) } } }
const hmac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex')

type State = { stripe: 'ok' | 'down' | 'badkey' | 'garbage' | 'timeout'; razorpayOrder: 'ok' | 'down'; gateway: 'up' | 'down'; rzpUser: 'pays' | 'closes' | 'tampered' | 'lost'; rzpScript: 'ok' | 'fail' }
const fresh = (): State => ({ stripe: 'ok', razorpayOrder: 'ok', gateway: 'up', rzpUser: 'pays', rzpScript: 'ok' })

const MAIN = `import * as stripe from './pay-stripe'
import * as rzp from './pay-rzp'
const out = (t: string) => { document.getElementById('out')!.textContent = t }
const run = async (p: Promise<unknown>) => out(JSON.stringify(await p))
const on = (id: string, fn: () => void) => document.getElementById(id)!.addEventListener('click', fn)
on('stripe', () => { void run(stripe.buy('plan')) })
on('rzp', () => { void run(rzp.buy('plan')) })
`
const PAGE = `<!doctype html><html><body><button id="stripe">stripe</button><button id="rzp">rzp</button><p id="out"></p></body></html>`

describe.skipIf(!chrome)('what a visitor gets when the payment provider works and when it does not', () => {
  let browser: Browser, web: Server, page: Page, frame: Frame
  let base = '', dir = '', html = ''
  let state = fresh()
  const orders: OrderRow[] = []
  const receipts: string[] = []
  const ownerAlerts: string[] = []
  let n = 0, k = 0

  const store: AppFnStore = {
    async project(id): Promise<ProjectRow | null> {
      const cfg = id === PID_S ? { provider: 'stripe', currency: 'USD', items: { plan: { name: 'Pro plan', amount: 2900 } } } : id === PID_R ? { provider: 'razorpay', currency: 'INR', items: { plan: { name: 'Pro plan', amount: 49900 } } } : null
      return cfg ? { id, name: 'Shop', user_id: OWNER, is_public: true, published_url: 'https://wyberai.com/app/shop', files: files(cfg) } : null
    },
    async ownerSecrets(_o, names) { return Object.fromEntries(names.filter(x => SECRETS[x]).map(x => [x, SECRETS[x]])) },
    async createOrder(row: NewOrderRow) { const o: OrderRow = { ...row, id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`, provider_ref: null, status: 'created', created_at: 'now', paid_at: null }; orders.push(o); return o },
    async setProviderRef(id, ref) { const o = orders.find(x => x.id === id); if (o) o.provider_ref = ref },
    async getOrder(_p, id) { return orders.find(x => x.id === id) ?? null },
    async findOrderByRef(_p, provider, ref) { return orders.find(x => x.provider === provider && x.provider_ref === ref) ?? null },
    async settle(id, status) { const o = orders.find(x => x.id === id); if (!o || o.status !== 'created') return false; o.status = status; return true },
  }

  // The pretend providers. They answer the way the real ones do (and fail the way they do).
  const fake: Fetcher = async (url) => {
    if (url.startsWith('https://api.stripe.com/v1/checkout/sessions')) {
      switch (state.stripe) {
        case 'ok': return { status: 200, text: JSON.stringify({ id: `cs_test_${++k}`, url: `${base}/checkout-page` }) }
        case 'down': return { status: 500, text: 'Internal error' }
        case 'badkey': return { status: 401, text: JSON.stringify({ error: { message: 'Invalid API Key provided' } }) }
        case 'garbage': return { status: 200, text: '<html>maintenance</html>' }
        case 'timeout': throw new Error('The operation was aborted due to timeout')
      }
    }
    if (url.startsWith('https://api.razorpay.com/v1/orders')) {
      return state.razorpayOrder === 'ok' ? { status: 200, text: JSON.stringify({ id: `order_test_${++k}` }) } : { status: 503, text: 'unavailable' }
    }
    throw new Error('unexpected call to ' + url)
  }
  const ctx: Ctx = { store, ip: '9.9.9.9', allow: () => true, fetcher: fake, onPaid: async (o) => { receipts.push(o.id) }, onKeyRefused: async (p, provider) => { ownerAlerts.push(`${p.id}:${provider}`) } }

  const stripeEvent = (o: OrderRow, over: Record<string, unknown> = {}) => JSON.stringify({ type: 'checkout.session.completed', data: { object: { client_reference_id: o.id, payment_status: 'paid', amount_total: o.amount, currency: o.currency.toLowerCase(), ...over } } })
  const stripeHook = (raw: string, secret = SECRETS.PAY_STRIPE_WEBHOOK_SECRET) => {
    const t = Math.floor(Date.now() / 1000)
    return handleWebhook('stripe', PID_S, raw, h => (h === 'stripe-signature' ? `t=${t},v1=${hmac(secret, `${t}.${raw}`)}` : null), ctx)
  }
  const rzpHook = (raw: string) => handleWebhook('razorpay', PID_R, raw, h => (h === 'x-razorpay-signature' ? hmac(SECRETS.PAY_RAZORPAY_WEBHOOK_SECRET, raw) : null), ctx)

  const pause = (ms = 300) => new Promise(r => setTimeout(r, ms))
  const press = async (id: string): Promise<Record<string, unknown>> => {
    await page.bringToFront()
    await frame.evaluate(() => { document.getElementById('out')!.textContent = '' })
    await (await frame.$('#' + id))!.click()
    await frame.waitForFunction(() => !!document.getElementById('out')!.textContent, { timeout: 20_000, polling: 100 })
    const text = await frame.evaluate(() => document.getElementById('out')!.textContent!)
    for (const p of await browser.pages()) if (p !== page) await p.close().catch(() => {})
    return JSON.parse(text)
  }
  const open = async () => {
    await page.goto(base + '/', { waitUntil: 'load' })
    for (let i = 0; i < 60; i++) {
      const child = page.frames().find(f => f !== page.mainFrame())
      if (child && await child.$('#out').catch(() => null)) { frame = child; return }
      await pause(250)
    }
    throw new Error('the app did not appear in the frame')
  }

  beforeAll(async () => {
    web = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x')
      res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
      if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end() }
      let body = ''
      req.on('data', c => { body += c })
      req.on('end', async () => {
        if (url.pathname === '/') {
          res.setHeader('Content-Type', 'text/html')
          return res.end(`<!doctype html><iframe id="f" sandbox="${PUBLISHED_APP_SANDBOX}" style="width:900px;height:600px"></iframe><script>fetch('/doc',{method:'POST',body:'{}'}).then(r=>r.text()).then(t=>{document.getElementById('f').srcdoc=t})</script>`)
        }
        if (url.pathname === '/doc') { res.setHeader('Content-Type', 'text/plain'); return res.end(injectStorageShim(html, {})) }
        if (url.pathname === '/checkout-page') { res.setHeader('Content-Type', 'text/html'); return res.end('<h1>provider checkout page</h1>') }
        if (url.pathname === '/api/app-fn') {
          if (state.gateway === 'down') return req.socket.destroy()
          const reply = await handleAppFunction(JSON.parse(body || '{}'), ctx)
          res.statusCode = reply.status; res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(reply.body))
        }
        // Stands in for the person at Razorpay's payment window: what they do decides what the page hears back.
        if (url.pathname === '/__rzpuser') {
          res.setHeader('Content-Type', 'application/json')
          const order = url.searchParams.get('order') ?? ''
          if (state.rzpUser === 'closes') return res.end(JSON.stringify({ action: 'close' }))
          if (state.rzpUser === 'lost') return res.end(JSON.stringify({ action: 'hang' }))
          return res.end(JSON.stringify({ action: 'pay', signature: state.rzpUser === 'tampered' ? 'deadbeef' : hmac(SECRETS.PAY_RAZORPAY_KEY_SECRET, `${order}|pay_test_1`) }))
        }
        res.statusCode = 204; res.end()
      })
    })
    await new Promise<void>(done => web.listen(0, '127.0.0.1', done))
    base = `http://127.0.0.1:${(web.address() as { port: number }).port}`

    dir = mkdtempSync(join(tmpdir(), 'wyber-pay-'))
    writeFileSync(join(dir, 'main.ts'), MAIN)
    writeFileSync(join(dir, 'pay-stripe.ts'), clientSource(PID_S, base, 'stripe'))
    writeFileSync(join(dir, 'pay-rzp.ts'), clientSource(PID_R, base, 'razorpay'))
    const bundle = await build({ entryPoints: [join(dir, 'main.ts')], bundle: true, write: false, format: 'iife', define: { 'process.env.NODE_ENV': '"production"' } })
    html = PAGE.replace('</body>', () => `<script>${bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body>`)

    const puppeteer = (await import('puppeteer-core')).default
    browser = await puppeteer.launch({ executablePath: chrome, headless: true })
    page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', r => {
      if (r.url() === 'https://checkout.razorpay.com/v1/checkout.js') {
        if (state.rzpScript === 'fail') return void r.abort()
        // Razorpay's own script, pretended: opening it asks the pretend person what to do, then calls the app's handler the way the real one does.
        return void r.respond({ status: 200, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: `
          window.Razorpay = function (o) { this.o = o };
          window.Razorpay.prototype.open = function () { var o = this.o; fetch('${base}/__rzpuser?order=' + o.order_id).then(function (r) { return r.json() }).then(function (d) {
            if (d.action === 'close') return o.modal.ondismiss();
            if (d.action === 'hang') return;
            o.handler({ razorpay_payment_id: 'pay_test_1', razorpay_signature: d.signature });
          }) };` })
      }
      void r.continue()
    })
  }, 120_000)

  afterAll(async () => { await browser?.close(); web?.close(); if (dir) rmSync(dir, { recursive: true, force: true }) })
  beforeEach(async () => { state = fresh(); receipts.length = 0; ownerAlerts.length = 0; orders.length = 0; await open() }, 60_000)

  describe('Stripe', () => {
    it('opens the provider page, then is paid by the signed message, once, even when the provider repeats it', async () => {
      const r = await press('stripe')
      expect(r).toMatchObject({ ok: true, status: 'opened' })
      expect(orders).toHaveLength(1)
      expect(orders[0]).toMatchObject({ status: 'created', amount: 2900, currency: 'USD' })
      expect((await stripeHook(stripeEvent(orders[0]))).status).toBe(200)
      expect((await stripeHook(stripeEvent(orders[0]))).status).toBe(200)
      expect(orders[0].status).toBe('paid')
      expect(receipts).toEqual([orders[0].id])
    }, 60_000)

    it.each([['down', 'the provider is down'], ['garbage', 'the provider answers with a web page instead of data'], ['timeout', 'the provider takes too long']] as const)(
      'says nothing was charged and records a failed order when %s', async (mode, _why) => {
        state.stripe = mode
        const r = await press('stripe')
        expect(r.ok).toBe(false)
        expect(String(r.error)).toBe('The payment service did not answer. Nothing was charged.')
        expect(orders[0].status).toBe('failed')
        expect(receipts).toHaveLength(0)
      }, 60_000)

    it('tells the visitor the shop cannot take payments, and tells the owner, when the provider refuses the owner\'s key', async () => {
      state.stripe = 'badkey'
      const r = await press('stripe')
      expect(r).toMatchObject({ ok: false, error: 'This shop cannot take payments right now. Nothing was charged.' })
      expect(orders[0].status).toBe('failed')
      expect(ownerAlerts).toEqual([`${PID_S}:stripe`])
    }, 60_000)

    it('tells the visitor when our own gateway cannot be reached', async () => {
      state.gateway = 'down'
      const r = await press('stripe')
      expect(r).toMatchObject({ ok: false, error: 'Could not reach the payment service.' })
    }, 60_000)

    it('does not count a payment for the wrong amount, and does not send a receipt', async () => {
      await press('stripe')
      await stripeHook(stripeEvent(orders[0], { amount_total: 100 }))
      expect(orders[0].status).toBe('mismatch')
      expect(receipts).toHaveLength(0)
    }, 60_000)

    it('refuses a message that is not signed with the owner\'s webhook secret', async () => {
      await press('stripe')
      expect((await stripeHook(stripeEvent(orders[0]), 'someone-elses-secret')).status).toBe(400)
      expect(orders[0].status).toBe('created')
      expect(receipts).toHaveLength(0)
    }, 60_000)

    it('does not let a late "paid" message revive an order the provider already said had expired', async () => {
      await press('stripe')
      await stripeHook(JSON.stringify({ type: 'checkout.session.expired', data: { object: { client_reference_id: orders[0].id } } }))
      await stripeHook(stripeEvent(orders[0]))
      expect(orders[0].status).toBe('failed')
      expect(receipts).toHaveLength(0)
    }, 60_000)
  })

  describe('Razorpay', () => {
    it('is paid when the person pays in the window: the receipt is checked and the app is told', async () => {
      const r = await press('rzp')
      expect(r).toMatchObject({ ok: true, status: 'paid' })
      expect(orders[0]).toMatchObject({ status: 'paid', amount: 49900, currency: 'INR' })
      expect(receipts).toHaveLength(1)
    }, 60_000)

    it('says the window was closed, and leaves the order unpaid', async () => {
      state.rzpUser = 'closes'
      const r = await press('rzp')
      expect(r).toMatchObject({ ok: false, status: 'closed', error: 'The payment window was closed.' })
      expect(orders[0].status).toBe('created')
    }, 60_000)

    it('refuses a receipt that was changed in the browser', async () => {
      state.rzpUser = 'tampered'
      const r = await press('rzp')
      expect(r).toMatchObject({ ok: false, error: 'The payment could not be verified.' })
      expect(orders[0].status).toBe('created')
      expect(receipts).toHaveLength(0)
    }, 60_000)

    it('says so when Razorpay\'s payment window cannot load', async () => {
      state.rzpScript = 'fail'
      const r = await press('rzp')
      expect(r).toMatchObject({ ok: false, error: 'The payment window could not load.' })
    }, 60_000)

    it('says nothing was charged when Razorpay cannot make the order', async () => {
      state.razorpayOrder = 'down'
      const r = await press('rzp')
      expect(r).toMatchObject({ ok: false, error: 'The payment service did not answer. Nothing was charged.' })
      expect(orders[0].status).toBe('failed')
    }, 60_000)

    it('still records the payment from the signed message when the buyer\'s browser was lost before it could confirm', async () => {
      state.rzpUser = 'lost'
      await frame.evaluate(() => { document.getElementById('out')!.textContent = '' })
      await (await frame.$('#rzp'))!.click()
      for (let i = 0; i < 40 && !orders[0]?.provider_ref; i++) await pause(250)
      const raw = JSON.stringify({ event: 'order.paid', payload: { payment: { entity: { order_id: orders[0].provider_ref, amount: orders[0].amount, currency: 'INR' } } } })
      expect((await rzpHook(raw)).status).toBe(200)
      expect(orders[0].status).toBe('paid')
      expect(receipts).toHaveLength(1)
    }, 60_000)
  })
})
