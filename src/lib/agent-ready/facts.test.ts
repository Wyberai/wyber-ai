import { describe, it, expect } from 'vitest'
import { extractFacts, parseHours, readSnapshot, readJsonLd, withJsonLd, buildJsonLd, factsToMarkdown, jsonLdScript } from './facts'

const URL = 'https://wyberai.com/app/spoke'
// What the publish-time snapshot looks like: allowlisted tags only.
const SNAP = `<header><h1>Spoke and Chain</h1></header><main>
<section><h2>Services</h2><ul>
<li>Puncture repair — from Rs 150</li><li>Full service: Rs 600</li><li>Custom build — quote on request</li><li>Gear tuning <strong>₹1,200</strong></li></ul></section>
<section><h2>Prices</h2><table><thead><tr><th>Service</th><th>Price</th></tr></thead><tbody><tr><td>Brake pads</td><td>Rs 450</td></tr><tr><td>Chain oil, 100 ml</td><td>Rs 180</td></tr></tbody></table></section>
<section><h2>Visit us</h2><address>Shop 4, Lane 2, Baner Road, Pune 411045</address>
<p>Mon–Sat 9am–7pm</p><p>Sunday: closed</p>
<p>Call us: <a href="tel:+919000000000">+91 90000 00000</a></p>
<p>Email <a href="mailto:hello@spokeandchain.in">hello@spokeandchain.in</a></p>
<p><a href="https://wa.me/919000000000">Chat on WhatsApp</a> <a href="https://www.instagram.com/spokeandchain/">Instagram</a></p></section></main>`
const HTML = `<html><head><title>Spoke and Chain | Bicycle repairs in Pune</title><meta name="description" content="Honest bicycle repairs with fixed prices."></head><body></body></html>`

describe('facts read from a page', () => {
  const f = extractFacts({ html: HTML, snapshot: SNAP, url: URL, now: new Date('2026-12-12T00:00:00Z') })

  it('finds name and description, with where they came from', () => {
    expect(f.name).toMatchObject({ value: 'Spoke and Chain', source: 'meta' })
    expect(f.description?.value).toBe('Honest bicycle repairs with fixed prices.')
  })
  it('finds contact from links first, with the words as evidence', () => {
    expect(f.phones).toHaveLength(1)
    expect(f.phones[0]).toMatchObject({ value: '+919000000000', source: 'link' })
    expect(f.whatsapp?.value).toBe('+919000000000')
    expect(f.emails.map(e => e.value)).toEqual(['hello@spokeandchain.in'])
    expect(f.social).toEqual([{ network: 'instagram', url: 'https://www.instagram.com/spokeandchain/' }])
  })
  it('finds the address and the opening hours, and reads the hours into days and times', () => {
    expect(f.address?.value).toBe('Shop 4, Lane 2, Baner Road, Pune 411045')
    const mon = f.hours.find(h => /Mon/.test(h.text))!
    expect(mon.parsed).toEqual({ days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '09:00', closes: '19:00' })
    expect(f.hours.some(h => /Sunday: closed/.test(h.text) && !h.parsed)).toBe(true)
  })
  it('finds prices in lists and tables, with "from", the currency and the line they came from', () => {
    const by = Object.fromEntries(f.offers.map(o => [o.name, o]))
    expect(by['Puncture repair']).toMatchObject({ amount: 150, currency: 'INR', from: true, currencyGuessed: false })
    expect(by['Full service']).toMatchObject({ amount: 600, from: false })
    expect(by['Gear tuning']).toMatchObject({ amount: 1200 })
    expect(by['Brake pads']).toMatchObject({ amount: 450 })
    expect(by['Custom build']).toBeUndefined()
    expect(by['Puncture repair'].evidence).toContain('from Rs 150')
  })
  it('says what it did not find, and invents nothing', () => {
    expect(f.missing).toEqual([])
    const bare = extractFacts({ html: '<html><head><title>Built with WyberAi</title></head></html>', snapshot: '<p>Welcome to our shop. We sell good things.</p>', url: URL })
    expect(bare.name).toBeUndefined()
    expect(bare.phones).toEqual([])
    expect(bare.missing).toEqual(['name', 'phone', 'email', 'address', 'opening hours', 'prices'])
    expect(bare.problems.join(' ')).toMatch(/No phone number, email or WhatsApp/)
    expect(bare.jsonLd).toBeUndefined()
  })
  it('is the same every time', () => {
    expect(JSON.stringify(extractFacts({ html: HTML, snapshot: SNAP, url: URL, now: new Date(0) }))).toBe(JSON.stringify(extractFacts({ html: HTML, snapshot: SNAP, url: URL, now: new Date(0) })))
  })
})

describe('contact details that are not real', () => {
  it('leaves out placeholder emails, years, repeated digits and other people’s numbers in prices', () => {
    const f = extractFacts({ url: URL, html: '', snapshot: '<p>Email: you@example.com or info@yourdomain.com</p><p>Call 0000000000</p><p>Since 2012 2024</p><p>Rs 450 per visit, contact us</p><p>Mail <a href="mailto:real@shop.in">us</a></p>' })
    expect(f.emails.map(e => e.value)).toEqual(['real@shop.in'])
    expect(f.phones).toEqual([])
  })
  it('reads a number written in the page text when it has no link, only where the line talks about calling', () => {
    const f = extractFacts({ url: URL, html: '', snapshot: '<p>Phone: 020 2345 6789</p><p>Order id 123456789012</p>' })
    expect(f.phones.map(p => p.value)).toEqual(['020 2345 6789'])
  })
})

describe('opening hours', () => {
  it.each([
    ['Mon-Fri 10:00-18:00', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], '10:00', '18:00'],
    ['Open daily 8am to 10pm', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], '08:00', '22:00'],
    ['Monday to Saturday: 9 - 7pm', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], '09:00', '19:00'],
    ['Weekends 11am–4:30pm', ['Saturday', 'Sunday'], '11:00', '16:30'],
    ['Sat, Sun 1-5pm', ['Saturday', 'Sunday'], '13:00', '17:00'],
    ['Fri-Mon 10am-6pm', ['Friday', 'Saturday', 'Sunday', 'Monday'], '10:00', '18:00'],
    ['Open 24 hours, every day', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], '00:00', '23:59'],
  ])('%s', (text, days, opens, closes) => { expect(parseHours(text)).toEqual({ days, opens, closes }) })
  it('does not guess when it cannot read it', () => {
    expect(parseHours('Open when we are free')).toBeNull()
    expect(parseHours('Mon-Sat')).toBeNull()
    expect(parseHours('9am-7pm')).toBeNull()
  })
})

describe('the structured data a page already has', () => {
  const ld = (o: unknown) => `<script type="application/ld+json">${typeof o === 'string' ? o : JSON.stringify(o)}</script>`
  it('reads blocks, arrays and graphs, and counts the ones that are not JSON', () => {
    const r = readJsonLd(`<head>${ld({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: 'A' })}${ld('{oops')}${ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', name: 'W' }, { '@type': 'Organization', name: 'O' }] })}</head>`)
    expect(r.nodes.map(n => n['@type'])).toEqual(['LocalBusiness', 'WebSite', 'Organization'])
    expect(r.invalid).toBe(1)
  })
  it('reports a broken block, a missing context, a placeholder address and a phone that is not on the page', () => {
    const html = `<head>${ld('{bad')}${ld({ '@type': 'LocalBusiness', name: 'Spoke', url: 'https://dental-clinic.example.com/', telephone: '+91 80000 11111', email: 'old@spoke.in' })}</head>`
    const f = extractFacts({ html, snapshot: SNAP, url: URL })
    const text = f.problems.join(' | ')
    expect(text).toMatch(/could not be read/); expect(text).toMatch(/no @context/); expect(text).toMatch(/placeholder address/); expect(text).toMatch(/phone \+91 80000 11111/); expect(text).toMatch(/email old@spoke.in/)
    expect(f.jsonLdNeeded).toBe(true)
  })
  it('leaves good structured data alone: nothing to add and nothing reported', () => {
    const html = `<head>${ld({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: 'Spoke and Chain', telephone: '+91 90000 00000', url: URL })}</head>`
    const f = extractFacts({ html, snapshot: SNAP, url: URL })
    expect(f.problems).toEqual([])
    expect(f.jsonLdNeeded).toBe(false)
    expect(f.jsonLd).toBeUndefined()
    expect(withJsonLd(html, f)).toBe(html)
  })
})

describe('structured data built from the facts', () => {
  const f = extractFacts({ html: HTML, snapshot: SNAP, url: URL })
  it('has only what was found, in schema.org form', () => {
    const j = buildJsonLd(f)!
    expect(j).toMatchObject({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: 'Spoke and Chain', url: URL, telephone: '+919000000000', email: 'hello@spokeandchain.in', address: { '@type': 'PostalAddress', streetAddress: 'Shop 4, Lane 2, Baner Road, Pune 411045' }, sameAs: ['https://www.instagram.com/spokeandchain/'] })
    expect((j.openingHoursSpecification as unknown[])[0]).toMatchObject({ dayOfWeek: expect.arrayContaining(['Monday']), opens: '09:00', closes: '19:00' })
    const first = ((j.hasOfferCatalog as { itemListElement: { itemOffered: { name: string }; priceSpecification: Record<string, unknown> }[] }).itemListElement)[0]
    expect(first.itemOffered.name).toBe('Puncture repair')
    expect(first.priceSpecification).toMatchObject({ price: 150, priceCurrency: 'INR', minPrice: 150 })
  })
  it('is an Organization when only a name is known, and nothing when there is no name', () => {
    const only = extractFacts({ html: '<head><meta property="og:site_name" content="Acme"></head>', snapshot: '<p>Hello</p>', url: URL })
    expect(buildJsonLd(only)).toMatchObject({ '@type': 'Organization', name: 'Acme' })
    expect(buildJsonLd(extractFacts({ html: '', snapshot: '<p>x</p>', url: URL }))).toBeUndefined()
  })
  it('leaves out a price whose currency was only a guess', () => {
    const g = extractFacts({ html: HTML, snapshot: '<ul><li>Haircut — $40</li></ul>', url: URL })
    expect(g.offers[0]).toMatchObject({ currency: 'USD', currencyGuessed: true })
    expect(buildJsonLd(g)!.hasOfferCatalog).toBeUndefined()
  })
  it('is added to a page that has none, once, and never breaks out of its element', () => {
    const page = '<html><head><title>x</title></head><body></body></html>'
    const out = withJsonLd(page, f)
    expect(out).toContain('data-wyber-facts')
    expect(withJsonLd(out, f)).toBe(out)
    const evil = { jsonLd: { '@context': 'https://schema.org', '@type': 'Organization', name: '</script><script>alert(1)</script>' }, jsonLdNeeded: true }
    const s = jsonLdScript(evil.jsonLd)
    expect(s.match(/<\/script>/g)).toHaveLength(1)
    expect(JSON.parse(s.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')).name).toBe('</script><script>alert(1)</script>')
  })
  it('writes the facts as Markdown for llms.txt, and nothing when there are none', () => {
    const md = factsToMarkdown(f)
    expect(md).toMatch(/^## Facts/); expect(md).toContain('- Phone: +919000000000'); expect(md).toContain('Puncture repair: from 150 INR'); expect(md).toContain('Anything not listed was not found')
    expect(factsToMarkdown(extractFacts({ html: '', snapshot: '<p>x</p>', url: URL }))).toBe('')
  })
})

describe('reading a snapshot', () => {
  it('makes one line of a table row and survives odd markup', () => {
    const r = readSnapshot('<table><tr><td>Brake pads</td><td>Rs 450</td></tr></table><p>a<br>b</p><address>1 Road<br>Pune</address><a href="tel:123">x</a>')
    expect(r.lines.map(l => l.text)).toEqual(expect.arrayContaining(['Brake pads — Rs 450', 'a b']))
    expect(r.addresses).toEqual(['1 Road, Pune'])
    for (const s of ['', '<', '<p>', '<tr><td>', '<a href=">x</a>']) expect(() => extractFacts({ html: s, snapshot: s, url: URL })).not.toThrow()
  })
})

describe('prices in cards (title in one element, price in the next)', () => {
  it('gives a price-only line to the title just above it, once', () => {
    const f = extractFacts({ url: URL, html: '', snapshot: '<h3>Puncture and tyre care</h3><p>Same-day fixes.</p><p>From Rs 150</p><h3>Full service</h3><p>Brakes, gears, chain.</p><p>Rs 600</p><h3>Pickup</h3><p>Free nearby</p>' })
    expect(f.offers.map(o => [o.name, o.amount, o.from])).toEqual([['Puncture and tyre care', 150, true], ['Full service', 600, false]])
  })
  it('does not borrow a title that is too far away, or a price from a heading', () => {
    const f = extractFacts({ url: URL, html: '', snapshot: '<h3>About us</h3><p>a</p><p>b</p><p>c</p><p>d</p><p>Rs 500</p>' })
    expect(f.offers).toEqual([])
  })
})

import { readFileSync } from 'node:fs'
import { storeFacts, readFacts, factsPath } from './store'

describe('publishing the facts', () => {
  const memory = () => {
    const files = new Map<string, string>()
    return { files, admin: { storage: { from: () => ({ upload: async (p: string, body: string) => { files.set(p, body); return { error: null } }, download: async (p: string) => ({ data: files.has(p) ? new Blob([files.get(p)!]) : null }) }) } } }
  }
  it('stores them beside the page and reads them back, and refuses a file that is not ours', async () => {
    const { admin, files } = memory()
    const out = await storeFacts(admin, { projectId: 'p1', url: URL, html: HTML, snapshot: SNAP })
    expect(out.stored).toBe(true)
    expect((await readFacts(admin, 'p1'))?.name?.value).toBe('Spoke and Chain')
    files.set(factsPath('p2'), '{"schema":"other"}')
    expect(await readFacts(admin, 'p2')).toBeNull()
    expect(await readFacts(admin, 'nope')).toBeNull()
    files.set(factsPath('p3'), '{broken')
    expect(await readFacts(admin, 'p3')).toBeNull()
  })
  it('never stops a publish', async () => {
    const down = { storage: { from: () => ({ upload: async () => ({ error: new Error('down') }), download: async () => ({ data: null }) }) } }
    await expect(storeFacts(down, { projectId: 'p', url: URL, html: HTML, snapshot: SNAP })).resolves.toMatchObject({ stored: false })
    await expect(storeFacts({ storage: { from: () => { throw new Error('boom') } } } as never, { projectId: 'p', url: URL })).resolves.toEqual({ stored: false, missing: [] })
  })
  it('is written after the snapshot on publish, and removed on unpublish', () => {
    const route = readFileSync('src/app/api/publish/route.ts', 'utf8')
    expect(route).toMatch(/snapshot\.html`, snapshot[\s\S]{0,300}storeFacts\(admin, \{ projectId, url: publishedUrl, html: htmlForSnapshot, snapshot \}\)/)
    expect(route).toMatch(/actionsPath\(projectId\),\s*\n\s*factsPath\(projectId\),/)
  })
  it('is added to the page as structured data only where the site has none (main address and custom domain)', () => {
    expect(readFileSync('src/app/app/[slug]/page.tsx', 'utf8')).toContain('withJsonLd(fixPlaceholderDomains(')
    expect(readFileSync('src/app/api/serve-custom-domain/route.ts', 'utf8')).toContain('html = withJsonLd(html, await readFacts(')
  })
})
