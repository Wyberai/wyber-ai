// @vitest-environment node
// A real site built from the real sections library, rendered in real Chrome through the real publish-time snapshot, then read for facts.
// Needs LOCAL_CHROME_PATH and the internet (the preview loads React from esm.sh), so it is skipped otherwise.
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/web-bundle/route'
import { renderStaticSnapshot } from '@/lib/seo/static-snapshot'
import { WYBER_SECTIONS_SOURCE } from '@/lib/wyber-sections'
import { WYBER_UI_KIT_SOURCE } from '@/lib/wyber-ui-kit'
import { extractFacts } from './facts'

const APP = `import React from 'react'
import { HeaderBar, HeroCentered, FeaturesIndex, ContactCards, FooterColumns } from './wyber-sections'
export default function App() { return (<main className="min-h-screen bg-background text-foreground">
<HeaderBar brand="Spoke and Chain" links={[{ label: 'Services', href: '#services' }]} cta={<a href="tel:+919000000000">Call us</a>} />
<HeroCentered eyebrow="Pune, since 2012" headline="Bicycle repairs that last" accent="the whole season" sub="Honest work, fixed prices." cta="Book a service" />
<FeaturesIndex eyebrow="Services" title="What we do" description="Everything a bicycle needs." items={[{ title: 'Puncture and tyre care', text: 'Same-day fixes.', meta: 'From Rs 150' }, { title: 'Full service', text: 'Brakes, gears, chain.', meta: 'Rs 600' }, { title: 'Pickup and drop', text: 'We collect from your door.', meta: 'Free nearby' }]} />
<ContactCards eyebrow="Visit us" title="Come by the shop" description="No appointment needed." facts={[{ label: 'Address', value: 'Shop 4, Lane 2, Baner Road, Pune' }, { label: 'Hours', value: 'Mon to Sat, 9am to 7pm' }, { label: 'Phone', value: '+91 90000 00000' }]} />
<FooterColumns brand="Spoke and Chain" description="Bicycle repairs in Pune." columns={[{ title: 'Pages', links: [{ label: 'Services', href: '#services' }] }]} note="Made with care in Pune" />
</main>) }
`

describe.skipIf(!process.env.LOCAL_CHROME_PATH)('facts from a real rendered site', () => {
  it('finds the contact details, hours and prices the page really shows', async () => {
    const files = { 'src/App.tsx': APP, 'src/index.css': ':root{--background:40 40% 97%;--foreground:220 35% 12%}', 'src/wyber-sections.tsx': WYBER_SECTIONS_SOURCE, 'src/wyber-ui.tsx': WYBER_UI_KIT_SOURCE }
    const res = await POST(new NextRequest('http://x/api/web-bundle', { method: 'POST', body: JSON.stringify({ files, projectId: 'p' }) }))
    const built = await res.json() as { html?: string; error?: string }
    expect(built.error).toBeFalsy()
    const snapshot = await renderStaticSnapshot(built.html!)
    expect(snapshot).toBeTruthy()
    if (process.env.FACTS_SHOW) console.log(snapshot!.replace(/></g, '>\n<'))
    const f = extractFacts({ html: '<html><head><title>Spoke and Chain | Bicycle repairs in Pune</title></head></html>', snapshot, url: 'https://wyberai.com/app/spoke' })
    if (process.env.FACTS_SHOW) console.log(JSON.stringify({ name: f.name, phones: f.phones, address: f.address, hours: f.hours, offers: f.offers, missing: f.missing }, null, 1))
    expect(f.name?.value).toBe('Spoke and Chain')
    expect(f.phones.map(p => p.value)).toEqual(['+919000000000'])
    expect(f.address?.value).toMatch(/Baner Road, Pune/)
    expect(f.hours.some(h => h.parsed?.opens === '09:00' && h.parsed.closes === '19:00' && h.parsed.days.length === 6)).toBe(true)
    expect(f.offers.map(o => [o.name, o.amount])).toEqual(expect.arrayContaining([['Puncture and tyre care', 150], ['Full service', 600]]))
  }, 120_000)
})
