// What a downloaded report says, in plain words, with what to do about it. Reads three kinds, the ones people can get without any
// account being connected to us: Google Search Console (how people find you on Google), Google Analytics 4 (what visitors do) and a
// social network's post report. Every sentence comes from a number in the file; nothing is guessed. Pure: the same file gives the same answer.

import { parseTables, toNumber, toSeconds, type Table } from './csv'
import { plural, word } from '@/lib/plural'

export type ReportKind = 'search-console' | 'ga4' | 'social'
export interface Stat { label: string; value: string }
export interface Finding { title: string; detail: string; tone: 'good' | 'warn' | 'info'; /** What to ask the chat to do about it. */ action?: string }
export interface Analysis { kind: ReportKind | 'unknown'; label: string; rows: number; stats: Stat[]; findings: Finding[]; /** Short facts for the writer of next steps: aggregates and labels only. */ facts: Record<string, unknown>; notes: string[] }

const lc = (s: string) => s.toLowerCase()
const col = (t: Table, re: RegExp): number => t.header.findIndex(h => re.test(lc(h)))
const num = (r: string[], i: number): number | null => (i >= 0 ? toNumber(r[i]) : null)
const fmt = (n: number): string => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-IN') : String(Math.round(n * 10) / 10))
const sum = (xs: (number | null)[]): number => xs.reduce<number>((a, b) => a + (b ?? 0), 0)
const short = (s: string, n = 70) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const pctOf = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0)

// ── Search Console ─────────────────────────────────────────────────────────────────────────────────
const isSearch = (t: Table) => col(t, /^(top queries|queries?|query|top pages|pages?|page|countries|country|devices?|device|search appearance|date)$/) >= 0 && col(t, /^clicks$/) >= 0 && col(t, /^impressions$/) >= 0

function searchConsole(tables: Table[]): Analysis {
  const findings: Finding[] = [], stats: Stat[] = [], facts: Record<string, unknown> = {}
  let rows = 0
  const queries = tables.find(t => col(t, /^(top queries|queries?|query)$/) >= 0)
  const pages = tables.find(t => col(t, /^(top pages|pages?|page)$/) >= 0)
  const devices = tables.find(t => col(t, /^(devices?|device)$/) >= 0)
  const countries = tables.find(t => col(t, /^(countries|country)$/) >= 0)
  for (const t of tables) rows += t.rows.length

  const main = queries ?? pages ?? tables[0]
  const ic = col(main, /^clicks$/), ii = col(main, /^impressions$/), ip = col(main, /^position$/)
  const clicks = sum(main.rows.map(r => num(r, ic))), impressions = sum(main.rows.map(r => num(r, ii)))
  stats.push({ label: 'Clicks from Google', value: fmt(clicks) }, { label: 'Times you appeared', value: fmt(impressions) }, { label: 'Clicked when shown', value: `${pctOf(clicks, impressions)}%` })
  facts.clicks = clicks; facts.impressions = impressions

  if (queries) {
    const qi = col(queries, /^(top queries|queries?|query)$/)
    const list = queries.rows.map(r => ({ q: r[qi], clicks: num(r, ic) ?? 0, impr: num(r, ii) ?? 0, pos: ip >= 0 ? num(r, ip) : null })).filter(x => x.q)
    facts.topQueries = [...list].sort((a, b) => b.clicks - a.clicks || b.impr - a.impr).slice(0, 8).map(x => ({ q: short(x.q, 60), clicks: x.clicks, impressions: x.impr, position: x.pos }))
    const near = list.filter(x => x.pos != null && x.pos > 7 && x.pos <= 20 && x.impr >= 20).sort((a, b) => b.impr - a.impr).slice(0, 5)
    if (near.length) findings.push({ title: 'Close to the first page', tone: 'good', detail: `${near.map(x => `"${short(x.q, 40)}" (position ${Math.round((x.pos ?? 0) * 10) / 10}, shown ${fmt(x.impr)} ${word(x.impr, 'time')})`).join('; ')}. A little more on your page about these can move them up.`, action: `My site shows up on Google just below the first page for these searches: ${near.map(x => `"${x.q}"`).join(', ')}. Improve the matching page(s): put the words in the title, the first heading and the first paragraph, and add a short helpful section answering the search.` })
    facts.nearFirstPage = near.map(x => x.q)
    const medianImpr = [...list].sort((a, b) => a.impr - b.impr)[Math.floor(list.length / 2)]?.impr ?? 0
    const low = list.filter(x => x.impr >= Math.max(50, medianImpr * 2) && pctOf(x.clicks, x.impr) < 2 && (x.pos ?? 0) <= 10).sort((a, b) => b.impr - a.impr).slice(0, 4)
    if (low.length) findings.push({ title: 'Seen a lot, clicked rarely', tone: 'warn', detail: `${low.map(x => `"${short(x.q, 40)}" (${fmt(x.impr)} ${word(x.impr, 'view')}, ${pctOf(x.clicks, x.impr)}% clicked)`).join('; ')}. People see you and choose someone else. The page title and description are what they read: make them say clearly what you offer.`, action: `People see my site on Google for ${low.map(x => `"${x.q}"`).join(', ')} but rarely click. Rewrite the page titles and meta descriptions for the matching pages so they say clearly what I offer, in under 60 and 155 characters, and keep them honest.` })
    facts.lowClickThrough = low.map(x => x.q)
    const unseen = list.filter(x => x.clicks === 0 && x.impr >= 30).length
    if (unseen) findings.push({ title: 'Searches that never lead to a click', tone: 'info', detail: `${plural(unseen, 'search', 'searches')} showed your site 30 or more times and got no clicks.` })
  }
  if (pages) {
    const pi = col(pages, /^(top pages|pages?|page)$/)
    const pc = col(pages, /^clicks$/)
    const best = pages.rows.map(r => ({ p: r[pi], c: num(r, pc) ?? 0 })).sort((a, b) => b.c - a.c).slice(0, 3)
    if (best.length && best[0].c > 0) findings.push({ title: 'Your pages Google likes most', tone: 'good', detail: `${best.map(x => `${short(x.p, 60)} (${fmt(x.c)} ${word(x.c, 'click')})`).join('; ')}. Keep these up to date and link to your other pages from them.` })
    facts.topPages = best.map(x => ({ page: short(x.p, 80), clicks: x.c }))
  }
  if (devices) {
    const di = col(devices, /^(devices?|device)$/), dc = col(devices, /^clicks$/)
    const total = sum(devices.rows.map(r => num(r, dc)))
    const mobile = devices.rows.find(r => /mobile/i.test(r[di]))
    if (total > 0 && mobile) { const share = pctOf(num(mobile, dc) ?? 0, total); stats.push({ label: 'Clicks from phones', value: `${share}%` }); facts.mobileShare = share; if (share >= 60) findings.push({ title: 'Most of your Google visitors are on phones', tone: 'info', detail: `${share}% of clicks come from phones. Check every page on a small screen first.` }) }
  }
  if (countries) {
    const ci = col(countries, /^(countries|country)$/), cc = col(countries, /^clicks$/)
    facts.topCountries = countries.rows.map(r => ({ c: r[ci], clicks: num(r, cc) ?? 0 })).sort((a, b) => b.clicks - a.clicks).slice(0, 3)
  }
  if (clicks === 0 && impressions > 0) findings.push({ title: 'You appear, but nobody clicks', tone: 'warn', detail: 'Your pages were shown but got no clicks. Start with the page titles and descriptions.' })
  return { kind: 'search-console', label: 'Google Search Console', rows, stats, findings, facts, notes: [] }
}

// ── Google Analytics 4 ─────────────────────────────────────────────────────────────────────────────
const isGa4 = (t: Table) => col(t, /^(page path|page title|page location|landing page|session (default )?channel|first user (default )?channel|event name|country|device category|city|source|session source|first user source)/) >= 0 && col(t, /^(views|sessions|active users|users|total users|event count|new users|engaged sessions)$/) >= 0

function ga4(tables: Table[]): Analysis {
  const findings: Finding[] = [], stats: Stat[] = [], facts: Record<string, unknown> = {}
  let rows = 0
  for (const t of tables) rows += t.rows.length
  const channels = tables.find(t => col(t, /channel/) >= 0 || col(t, /^(session |first user )?source/) >= 0)
  const pages = tables.find(t => col(t, /^(page path|page title|page location|landing page)/) >= 0)
  const events = tables.find(t => col(t, /^event name/) >= 0)
  const devices = tables.find(t => col(t, /^device category/) >= 0)
  const countries = tables.find(t => col(t, /^country/) >= 0)
  const users = (t: Table) => col(t, /^(active users|users|total users)$/)

  if (channels) {
    const ci = col(channels, /channel/) >= 0 ? col(channels, /channel/) : col(channels, /source/)
    const ui = users(channels) >= 0 ? users(channels) : col(channels, /^sessions$/)
    const total = sum(channels.rows.map(r => num(r, ui)))
    const ranked = channels.rows.map(r => ({ c: r[ci], n: num(r, ui) ?? 0 })).sort((a, b) => b.n - a.n)
    facts.channels = ranked.slice(0, 6).map(x => ({ channel: x.c, users: x.n, share: pctOf(x.n, total) }))
    if (total > 0) stats.push({ label: 'Visitors', value: fmt(total) })
    if (ranked[0] && total > 0) findings.push({ title: `Most visitors come from ${ranked[0].c}`, tone: 'info', detail: `${pctOf(ranked[0].n, total)}% of visitors. ${/direct/i.test(ranked[0].c) ? 'Direct means they typed your address or used a saved link: Google cannot tell where they heard of you. Add a tracking link to what you share.' : /organic search/i.test(ranked[0].c) ? 'People are finding you on Google. Keep improving your pages for the searches that bring them.' : /social/i.test(ranked[0].c) ? 'Social posts are working for you. Keep posting and add a clear link to your site.' : 'Keep doing what brings them, and try one more way to be found.'}` })
    const eng = col(channels, /engagement rate/)
    if (eng >= 0) {
      const best = channels.rows.map(r => ({ c: r[ci], e: num(r, eng) ?? 0, n: num(r, ui) ?? 0 })).filter(x => x.n >= 10).sort((a, b) => b.e - a.e)
      if (best.length > 1) findings.push({ title: `${best[0].c} visitors stay the most engaged`, tone: 'good', detail: `${fmt(best[0].e <= 1 ? best[0].e * 100 : best[0].e)}% engagement, against ${fmt(best[best.length - 1].e <= 1 ? best[best.length - 1].e * 100 : best[best.length - 1].e)}% for ${best[best.length - 1].c}. Put more effort where people actually read.` })
    }
  }
  if (pages) {
    const pi = col(pages, /^(page path|page title|page location|landing page)/)
    const vi = col(pages, /^(views|sessions)$/) >= 0 ? col(pages, /^(views|sessions)$/) : users(pages)
    const ti = col(pages, /average engagement time/)
    const list = pages.rows.map(r => ({ p: r[pi], v: num(r, vi) ?? 0, t: ti >= 0 ? toSeconds(r[ti]) : null })).sort((a, b) => b.v - a.v)
    const total = sum(list.map(x => x.v))
    facts.topPages = list.slice(0, 6).map(x => ({ page: short(x.p, 80), views: x.v, seconds: x.t }))
    if (total > 0) stats.push({ label: 'Page views', value: fmt(total) })
    if (list[0]) findings.push({ title: 'Your most visited page', tone: 'info', detail: `${short(list[0].p, 70)} has ${fmt(list[0].v)} ${word(list[0].v, 'view')} (${pctOf(list[0].v, total)}% of all). Make sure it says what to do next, with one clear button.` })
    const quick = list.filter(x => x.t != null && x.t < 10 && x.v >= Math.max(20, total * 0.05)).slice(0, 3)
    if (quick.length) findings.push({ title: 'Busy pages people leave quickly', tone: 'warn', detail: `${quick.map(x => `${short(x.p, 50)} (${plural(Math.round(x.t ?? 0), 'second')} on average)`).join('; ')}. Check that the top of each page matches what brought people there.`, action: `These pages get many visits but people leave in under 10 seconds: ${quick.map(x => x.p).join(', ')}. Improve the top of each: a clear headline that says what it is, one sentence of proof, and one obvious button.` })
  }
  if (events) {
    const ei = col(events, /^event name/), ci = col(events, /^event count/) >= 0 ? col(events, /^event count/) : col(events, /^(total users|users)$/)
    const list = events.rows.map(r => ({ e: r[ei], n: num(r, ci) ?? 0 })).sort((a, b) => b.n - a.n)
    facts.events = list.slice(0, 8)
    const goals = list.filter(x => /form_submit|generate_lead|purchase|sign_up|begin_checkout|contact|click_whatsapp|conversion/i.test(x.e))
    if (goals.length) findings.push({ title: 'People are taking action', tone: 'good', detail: goals.slice(0, 4).map(x => `${x.e}: ${fmt(x.n)}`).join('; ') + '.' })
    else findings.push({ title: 'No sign-ups, enquiries or purchases are being counted', tone: 'warn', detail: 'Google Analytics shows page views, but none of the actions that matter to a business. Set up key events (a form sent, a call tapped, a purchase) so you can see what works.', action: 'Add Google Analytics events for the actions that matter on my site: form submitted, call or WhatsApp button tapped, and purchase or sign-up completed.' })
  }
  if (devices) {
    const di = col(devices, /^device category/), ui = users(devices)
    const total = sum(devices.rows.map(r => num(r, ui)))
    const mobile = devices.rows.find(r => /mobile/i.test(r[di]))
    if (total > 0 && mobile) { const share = pctOf(num(mobile, ui) ?? 0, total); stats.push({ label: 'Visitors on phones', value: `${share}%` }); facts.mobileShare = share }
  }
  if (countries) {
    const ci = col(countries, /^country/), ui = users(countries)
    facts.topCountries = countries.rows.map(r => ({ c: r[ci], users: num(r, ui) ?? 0 })).sort((a, b) => b.users - a.users).slice(0, 3)
  }
  return { kind: 'ga4', label: 'Google Analytics 4', rows, stats, findings, facts, notes: tables.length === 1 ? ['This file holds one report. Download the Pages, the Traffic sources and the Events reports too, and add them one at a time, for a fuller picture.'] : [] }
}

// ── Social posts ───────────────────────────────────────────────────────────────────────────────────
const isSocial = (t: Table) => col(t, /impression|reach/) >= 0 && (col(t, /like|reaction|engagement|comment|share|repost|retweet|click/) >= 0) && (col(t, /post|content|tweet|caption|title|text|message/) >= 0 || col(t, /date|time/) >= 0)

function social(tables: Table[]): Analysis {
  const t = tables.find(isSocial)!
  const findings: Finding[] = [], stats: Stat[] = [], facts: Record<string, unknown> = {}
  const tx = t.header.findIndex(h => /post|content|tweet|caption|title|text|message/i.test(h) && !/link|url|id|type|date|time/i.test(h))
  const di = col(t, /date|time|published|created/)
  const imp = col(t, /impression|reach/)
  const ty = col(t, /^(post )?type$|format|media type|content type/)
  const parts = ['like', 'reaction', 'comment', 'share', 'repost', 'retweet', 'repl', 'click', 'save', 'engagement$'].map(k => t.header.findIndex(h => new RegExp(k, 'i').test(h) && !/rate|per|%/i.test(h)))
  const rate = col(t, /engagement rate/)
  const posts = t.rows.map(r => {
    const impressions = toNumber(r[imp]) ?? 0
    const direct = parts.map(i => (i >= 0 ? toNumber(r[i]) : null))
    const engaged = (sum(direct) > 0 ? sum(direct.slice(0, 8)) || sum(direct) : 0) || 0
    const er = rate >= 0 && toNumber(r[rate]) != null ? (toNumber(r[rate]) as number) * ((toNumber(r[rate]) as number) <= 1 ? 100 : 1) : impressions ? (engaged / impressions) * 100 : 0
    const when = di >= 0 ? new Date(r[di]) : null
    return { text: tx >= 0 ? r[tx] : '', impressions, engaged, er, when: when && !isNaN(when.getTime()) ? when : null, type: ty >= 0 ? lc(r[ty]) : '' }
  }).filter(p => p.impressions > 0)
  const total = sum(posts.map(p => p.impressions))
  stats.push({ label: 'Posts', value: String(posts.length) }, { label: 'Total views', value: fmt(total) })
  if (posts.length) {
    const avg = sum(posts.map(p => p.er)) / posts.length
    stats.push({ label: 'Average engagement', value: `${Math.round(avg * 10) / 10}%` })
    facts.posts = posts.length; facts.avgEngagement = Math.round(avg * 10) / 10
    const top = [...posts].filter(p => p.impressions >= 20).sort((a, b) => b.er - a.er).slice(0, 3)
    if (top.length) {
      findings.push({ title: 'Your best posts', tone: 'good', detail: top.map(p => `"${short(p.text || 'untitled', 70)}" (${Math.round(p.er * 10) / 10}% engaged, ${fmt(p.impressions)} ${word(p.impressions, 'view')})`).join('; ') + '. Say more like these.', action: `My best social posts were: ${top.map(p => `"${short(p.text, 100)}"`).join('; ')}. Write five new posts in the same style and on the same themes, for my business, without inventing facts.` })
      facts.bestPosts = top.map(p => ({ text: short(p.text, 100), engagement: Math.round(p.er * 10) / 10, views: p.impressions }))
    }
    const worst = [...posts].filter(p => p.impressions >= 20).sort((a, b) => a.er - b.er)[0]
    if (worst && posts.length > 4) findings.push({ title: 'What did not land', tone: 'info', detail: `"${short(worst.text || 'untitled', 70)}" got ${Math.round(worst.er * 10) / 10}% engagement. Look at what is different from your best posts.` })
    const withDay = posts.filter(p => p.when)
    if (withDay.length >= 6) {
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
      const by = new Map<number, number[]>()
      for (const p of withDay) by.set(p.when!.getDay(), [...(by.get(p.when!.getDay()) ?? []), p.er])
      const ranked = [...by.entries()].filter(([, v]) => v.length >= 2).map(([d, v]) => ({ d, avg: sum(v) / v.length, n: v.length })).sort((a, b) => b.avg - a.avg)
      if (ranked.length >= 2) { findings.push({ title: `${days[ranked[0].d]} works best for you`, tone: 'good', detail: `${days[ranked[0].d]} posts averaged ${Math.round(ranked[0].avg * 10) / 10}% engagement, against ${Math.round(ranked[ranked.length - 1].avg * 10) / 10}% on ${days[ranked[ranked.length - 1].d]}. Based on ${withDay.length} posts, so treat it as a hint.` }); facts.bestDay = days[ranked[0].d] }
    }
    const types = new Map<string, number[]>()
    for (const p of posts) if (p.type) types.set(p.type, [...(types.get(p.type) ?? []), p.er])
    const typed = [...types.entries()].filter(([, v]) => v.length >= 2).map(([k, v]) => ({ k, avg: sum(v) / v.length })).sort((a, b) => b.avg - a.avg)
    if (typed.length >= 2) findings.push({ title: `${typed[0].k} posts do best`, tone: 'good', detail: `${typed[0].k} averaged ${Math.round(typed[0].avg * 10) / 10}% engagement, against ${Math.round(typed[typed.length - 1].avg * 10) / 10}% for ${typed[typed.length - 1].k}.` })
    const tags = new Map<string, number[]>()
    for (const p of posts) for (const h of p.text.match(/#[\p{L}\p{N}_]{2,}/gu) ?? []) tags.set(h.toLowerCase(), [...(tags.get(h.toLowerCase()) ?? []), p.er])
    const hot = [...tags.entries()].filter(([, v]) => v.length >= 2).map(([k, v]) => ({ k, avg: sum(v) / v.length })).sort((a, b) => b.avg - a.avg).slice(0, 3)
    if (hot.length) findings.push({ title: 'Hashtags with the best results', tone: 'info', detail: hot.map(h => `${h.k} (${Math.round(h.avg * 10) / 10}%)`).join(', ') + '.' })
    if (posts.length < 5) findings.push({ title: 'Too few posts to draw conclusions', tone: 'info', detail: 'Post regularly for a few weeks, then download the report again. Patterns need at least ten posts.' })
  }
  return { kind: 'social', label: 'Social network report', rows: t.rows.length, stats, findings, facts, notes: ['This looks at the numbers in your report only. It never sees who liked or commented.'] }
}

export function analyzeReport(text: string, hint?: ReportKind): Analysis {
  const tables = parseTables(text)
  const empty: Analysis = { kind: 'unknown', label: 'Report', rows: 0, stats: [], findings: [], facts: {}, notes: [] }
  if (!tables.length) return { ...empty, notes: ['No table was found in that file. Download the report as a CSV file and try again.'] }
  const order: [ReportKind, (t: Table) => boolean, (t: Table[]) => Analysis][] = [['search-console', isSearch, searchConsole], ['ga4', isGa4, ga4], ['social', isSocial, social]]
  const sorted = hint ? [...order].sort((a, b) => (a[0] === hint ? -1 : b[0] === hint ? 1 : 0)) : order
  for (const [, test, run] of sorted) {
    const mine = tables.filter(test)
    if (mine.length) return run(mine)
  }
  return { ...empty, notes: ['This does not look like a Search Console, Google Analytics or social network report. Check that you downloaded the right one, and that it is a CSV file.'] }
}
