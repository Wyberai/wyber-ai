import { describe, expect, it } from 'vitest'
import { parseTables, toNumber, toSeconds } from './csv'
import { analyzeReport } from './analyze'

const GSC_QUERIES = `Top queries,Clicks,Impressions,CTR,Position
bicycle repair baner,42,900,4.67%,3.2
cycle service pune,3,1500,0.2%,6.1
puncture repair near me,1,300,0.33%,11.4
bike chain replacement,0,260,0%,14.8
spoke and chain,60,120,50%,1
random thing,0,10,0%,40
`
const GSC_PAGES = `Top pages,Clicks,Impressions,CTR,Position
https://shop.example.com/,80,2000,4%,5
https://shop.example.com/services,12,900,1.3%,8
`
const GSC_DEVICES = `Device,Clicks,Impressions,CTR,Position
Mobile,95,2500,3.8%,5
Desktop,40,900,4.4%,6
`
const GA4_PAGES = `# ----------------------------------------
# Pages and screens: Page path and screen class
# Account: Spoke and Chain
# Property: Website
# ----------------------------------------
# Start date: 20261101
# End date: 20261130
Page path and screen class,Views,Active users,Views per active user,Average engagement time per active user,Event count
/,"1,200",800,1.5,47,"3,500"
/services,300,250,1.2,6,700
/contact,90,80,1.1,52,200
`
const GA4_CHANNELS = `# Traffic acquisition: Session default channel group
Session default channel group,Users,Sessions,Engagement rate
Direct,500,600,0.4
Organic Search,300,350,0.7
Organic Social,40,45,0.2
`
const GA4_EVENTS = `Event name,Event count,Total users
page_view,"3,900",900
scroll,1200,500
click,300,200
`
const LINKEDIN = `Post title,Created date,Post type,Impressions,Likes,Comments,Reposts,Clicks
"Why we write down every repair, and what it saved a customer",2026-11-02,Text,1200,60,9,4,30
Opening on Sundays from this week #bicycle #pune,2026-11-04,Image,800,25,3,1,12
Our new workshop in Baner #bicycle,2026-11-09,Image,950,48,6,2,22
A quick chain tip #pune,2026-11-11,Text,300,3,0,0,1
Customer story: the 20 year old Hercules,2026-11-16,Image,1500,120,18,9,55
Monday motivation,2026-11-18,Text,200,1,0,0,0
`

describe('reading a downloaded file', () => {
  it('handles a byte-order mark, quoted commas, comment lines and several tables', () => {
    const t = parseTables('\uFEFF' + GA4_PAGES)
    expect(t).toHaveLength(1)
    expect(t[0].title).toMatch(/Pages and screens/)
    expect(t[0].header[0]).toBe('Page path and screen class')
    expect(t[0].rows[0]).toEqual(['/', '1,200', '800', '1.5', '47', '3,500'])
    expect(parseTables(`A,B\r\n1,2\r\n\r\nC,D\r\n3,4`)).toHaveLength(2)
    expect(parseTables('Name;Count\nx;5')[0].rows[0]).toEqual(['x', '5'])
    expect(parseTables('a\tb\n1\t2')[0].header).toEqual(['a', 'b'])
  })
  it('reads numbers and times the way people write them', () => {
    expect(toNumber('1,234')).toBe(1234)
    expect(toNumber('3.2%')).toBe(3.2)
    expect(toNumber('12K')).toBe(12000)
    expect(toNumber('abc')).toBeNull()
    expect(toSeconds('1m 23s')).toBe(83)
    expect(toSeconds('00:01:23')).toBe(83)
    expect(toSeconds('47.5')).toBe(47.5)
  })
})

describe('Search Console', () => {
  const a = analyzeReport(GSC_QUERIES + '\n' + GSC_PAGES + '\n' + GSC_DEVICES)
  it('is recognised and totals what Google reports', () => {
    expect(a.kind).toBe('search-console')
    expect(a.stats.map(s => s.label)).toEqual(expect.arrayContaining(['Clicks from Google', 'Times you appeared', 'Clicked when shown']))
    expect(a.stats.find(s => s.label === 'Clicks from Google')!.value).toBe('106')
  })
  it('finds what is close to the first page and what is seen but not clicked, from the numbers only', () => {
    const near = a.findings.find(f => f.title === 'Close to the first page')!
    expect(near.detail).toContain('puncture repair near me')
    expect(near.detail).toContain('bike chain replacement')
    expect(near.detail).not.toContain('random thing')
    expect(near.action).toContain('"puncture repair near me"')
    const low = a.findings.find(f => f.title === 'Seen a lot, clicked rarely')!
    expect(low.detail).toContain('cycle service pune')
    expect(low.detail).not.toContain('spoke and chain')
  })
  it('reads phones and pages, and keeps the facts to aggregates and short labels', () => {
    expect(a.facts.mobileShare).toBeCloseTo(70.4, 1)
    expect(a.findings.some(f => /phones/.test(f.title))).toBe(true)
    expect(JSON.stringify(a.facts).length).toBeLessThan(2500)
  })
})

describe('Google Analytics 4', () => {
  it('reads a pages report with its comment lines, and flags busy pages that people leave', () => {
    const a = analyzeReport(GA4_PAGES)
    expect(a.kind).toBe('ga4')
    expect(a.findings.find(f => f.title === 'Your most visited page')!.detail).toContain('/')
    const quick = a.findings.find(f => f.title === 'Busy pages people leave quickly')!
    expect(quick.detail).toContain('/services')
    expect(quick.detail).not.toContain('/contact')
    expect(a.notes[0]).toMatch(/one report/)
  })
  it('reads where visitors come from and who stays', () => {
    const a = analyzeReport(GA4_CHANNELS)
    expect(a.findings[0].title).toBe('Most visitors come from Direct')
    expect(a.findings[0].detail).toContain('Direct means')
    expect(a.findings.find(f => /stay the most engaged/.test(f.title))!.title).toBe('Organic Search visitors stay the most engaged')
  })
  it('says plainly when no action that matters is being counted', () => {
    const a = analyzeReport(GA4_EVENTS)
    expect(a.findings[0].title).toMatch(/No sign-ups, enquiries or purchases/)
    expect(a.findings[0].action).toContain('Google Analytics events')
  })
})

describe('a social network report', () => {
  const a = analyzeReport(LINKEDIN)
  it('is recognised and finds the best posts by how engaged people were', () => {
    expect(a.kind).toBe('social')
    expect(a.stats.find(s => s.label === 'Posts')!.value).toBe('6')
    const best = a.findings.find(f => f.title === 'Your best posts')!
    expect(best.detail).toContain('Customer story')
    expect(best.detail).not.toContain('Monday motivation')
    expect(best.action).toContain('Write five new posts')
  })
  it('finds what works, as hints, and never claims more than the file supports', () => {
    expect(a.findings.some(f => /posts do best/.test(f.title))).toBe(true)
    expect(a.findings.find(f => /Hashtags/.test(f.title))!.detail).toContain('#bicycle')
    expect(a.notes[0]).toMatch(/never sees who liked/)
    const few = analyzeReport(`Post,Date,Impressions,Likes\nOne,2026-11-01,100,5\nTwo,2026-11-02,100,4`)
    expect(few.findings.some(f => /Too few posts/.test(f.title))).toBe(true)
  })
})

describe('anything else', () => {
  it('says what to do rather than guessing', () => {
    expect(analyzeReport('').notes[0]).toMatch(/No table was found/)
    expect(analyzeReport('Name,Phone\nA,1\nB,2').notes[0]).toMatch(/does not look like/)
    expect(analyzeReport('Name,Phone\nA,1\nB,2').findings).toEqual([])
  })
  it('lets a hint pick when a file could be read two ways', () => {
    const both = `${GSC_QUERIES}\n${GA4_CHANNELS}`
    expect(analyzeReport(both).kind).toBe('search-console')
    expect(analyzeReport(both, 'ga4').kind).toBe('ga4')
  })
})
