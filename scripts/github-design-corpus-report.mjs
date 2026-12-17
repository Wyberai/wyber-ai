#!/usr/bin/env node
// Builds docs/github-design-corpus/REPORT.md from corpus.jsonl / skipped.jsonl / summary.json.
// Every number in the report is computed here from those files. Run after github-design-corpus.mjs.
//   node scripts/github-design-corpus-report.mjs [--aggregates]   (--aggregates prints the raw aggregates as JSON)

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIR = path.join(ROOT, 'docs', 'github-design-corpus')
const readJsonl = f => fs.readFileSync(path.join(DIR, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
const corpus = readJsonl('corpus.jsonl')
const skipped = readJsonl('skipped.jsonl')
const summary = JSON.parse(fs.readFileSync(path.join(DIR, 'summary.json'), 'utf8'))
const N = corpus.length

// ───────── helpers ─────────
const count = (arr, keyFn) => { const m = new Map(); for (const x of arr) for (const k of [].concat(keyFn(x) ?? [])) if (k != null) m.set(k, (m.get(k) || 0) + 1); return m }
const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, n)
const pct = (n, d = N) => d ? `${(100 * n / d).toFixed(1)}%` : '0%'
const table = (rows, head, d = N) => {
  const lines = [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`]
  for (const r of rows) lines.push(`| ${r.join(' | ')} |`)
  return lines.join('\n')
}
const rankTable = (m, n, label, denom = N) => table(top(m, n).map(([k, v]) => [String(k).replace(/\|/g, '/'), v, pct(v, denom)]), [label, 'Repos', 'Share'])
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }

// ───────── aggregates ─────────
// Merge spelling variants: "Inter", "Inter Variable", "InterVariable", "Inter var", "Inter Fallback" are one family.
const cleanFont = f => f.replace(/[-_]/g, ' ').replace(/[ ]+(variable|var|fallback)$/i, '').replace(/([a-z])Variable$/, '$1').replace(/[ ]+/g, ' ').trim()
const norm = f => cleanFont(f).toLowerCase().replace(/[ ]+/g, '')
const prettyFont = f => { const c = cleanFont(f); return c === c.toLowerCase() ? c.replace(/(^| )[a-z]/g, x => x.toUpperCase()) : c }
const canon = new Map() // normalised key -> display name (first seen)
for (const r of corpus) for (const f of r.fonts) { const k = norm(f); if (k && !canon.has(k)) canon.set(k, prettyFont(f)) }
const fontsOf = r => [...new Set(r.fonts.map(norm).filter(k => k && !/^sfmono/.test(k)))]
const fontRepos = count(corpus, fontsOf)
const reposWithFonts = corpus.filter(r => r.fonts.length).length
const pairRepos = new Map(); let pairable = 0
for (const r of corpus) {
  const f = fontsOf(r).sort()
  if (f.length < 2 || f.length > 3) continue
  pairable++
  for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) { const k = `${f[i]} + ${f[j]}`; pairRepos.set(k, (pairRepos.get(k) || 0) + 1) }
}
const display = k => k.split(' + ').map(x => canon.get(x) || x).join(' + ')
const MONO = /(mono|code|courier|consolas|menlo|jetbrains)/i
const nonMonoPairs = new Map([...pairRepos].filter(([k]) => !k.split(' + ').some(x => MONO.test(x))))

const withPrimary = corpus.filter(r => r.tokens.primaryHue)
const hueCount = count(withPrimary, r => r.tokens.primaryHue)
const withTheme = corpus.filter(r => r.tokens.defaultTheme)
const themeCount = count(withTheme, r => r.tokens.defaultTheme)
const hexRepos = count(corpus, r => [...new Set(r.topHexes)])
const tokenNameRepos = count(corpus, r => [...new Set(r.tokens.cssVars)])
const radiusRepos = count(corpus, r => [...new Set(r.tokens.radius.filter(v => !/calc/.test(v)))])
const radiusKeyRepos = count(corpus, r => [...new Set(r.tokens.radiusKeys)])
const withRadius = corpus.filter(r => r.tokens.radius.length).length
const withSpacingKeys = corpus.filter(r => r.tokens.spacingKeys.length).length
const spacingKeyRepos = count(corpus, r => [...new Set(r.tokens.spacingKeys)])
const twColourKeyRepos = count(corpus, r => [...new Set(r.tokens.tailwindColours)])
const shadowKeyRepos = count(corpus, r => [...new Set(r.tokens.shadowKeys)])
const withShadow = corpus.filter(r => r.tokens.shadowKeys.length).length
const darkMode = corpus.filter(r => r.tokens.darkMode).length
const shadcnVars = corpus.filter(r => r.tokens.hasShadcnVars).length
const colourCounts = corpus.filter(r => r.tokens.colourCount > 0).map(r => r.tokens.colourCount)

const catRepos = key => count(corpus, r => Object.keys(r[key] || {}))
const comp = catRepos('components'), sect = catRepos('sections'), nav = catRepos('navigation'), appl = catRepos('appLayouts')
const heroRepos = count(corpus, r => r.heroVariants)
const withHero = corpus.filter(r => (r.sections || {}).hero).length
const withHeroVariant = corpus.filter(r => r.heroVariants.length).length
const business = count(corpus, r => r.business.length ? r.business : ['unclassified'])
const sources = count(corpus, r => r.sources || [])
const frameworks = count(corpus, r => r.stack.frameworks)
const uiLibs = count(corpus, r => r.stack.uiLibs)
const twVer = count(corpus, r => r.stack.tailwind)
const shadcnStyle = count(corpus.filter(r => r.shadcn), r => `${r.shadcn.style || 'n/a'}`)
const shadcnBase = count(corpus.filter(r => r.shadcn), r => `${r.shadcn.baseColor || 'n/a'}`)
const licences = count(corpus, r => r.licence)
const starBands = [['20–49', 20, 49], ['50–199', 50, 199], ['200–999', 200, 999], ['1,000+', 1000, Infinity]]
const bandCount = starBands.map(([l, lo, hi]) => [l, corpus.filter(r => r.stars >= lo && r.stars <= hi).length])
const withDesignFiles = corpus.filter(r => r.evidence.designFilesParsed > 0).length
const withComponents = corpus.filter(r => r.evidence.componentFilesNamed > 0).length
const truncated = corpus.filter(r => r.evidence.treeTruncated).length
const comboHero = (v) => corpus.filter(r => r.heroVariants.includes(v)).length
const businessBy = (b, fn) => corpus.filter(r => r.business.includes(b)).filter(fn).length
const bizN = b => business.get(b) || 0

const A = { N, reposWithFonts, pairable, hueCount: Object.fromEntries(hueCount), themeCount: Object.fromEntries(themeCount), withPrimary: withPrimary.length,
  topFonts: top(fontRepos, 25).map(([k, v]) => [canon.get(k) || k, v]), topPairs: top(pairRepos, 15).map(([k, v]) => [display(k), v]),
  topNonMonoPairs: top(nonMonoPairs, 15).map(([k, v]) => [display(k), v]),
  topHexes: top(hexRepos, 15), topTokens: top(tokenNameRepos, 40), radius: top(radiusRepos, 10), radiusKeys: top(radiusKeyRepos, 10), spacingKeys: top(spacingKeyRepos, 15),
  twColourKeys: top(twColourKeyRepos, 25), shadowKeys: top(shadowKeyRepos, 10), withShadow, withRadius, withSpacingKeys, darkMode, shadcnVars,
  comp: top(comp, 30), sect: top(sect, 25), nav: top(nav, 10), appl: top(appl, 10), hero: top(heroRepos, 10), withHero, withHeroVariant,
  business: top(business, 20), frameworks: top(frameworks, 10), uiLibs: top(uiLibs, 30), twVer: top(twVer, 6), shadcnStyle: top(shadcnStyle, 6), shadcnBase: top(shadcnBase, 10),
  withDesignFiles, withComponents, truncated, medianColourVars: median(colourCounts) }
if (process.argv.includes('--aggregates')) { console.log(JSON.stringify(A, null, 1)); process.exit(0) }

// ───────── suggestions (written from the aggregates; numbers are interpolated, never typed) ─────────
let SUGGESTIONS = []
try { SUGGESTIONS = (await import('./github-design-corpus-suggestions.mjs')).default({ A, N, pct, top, fontRepos, pairRepos, canon, comp, sect, nav, appl, heroRepos, business, bizN, hueCount, themeCount,
  radiusRepos, uiLibs, tokenNameRepos, shadowKeyRepos, withShadow, darkMode, shadcnVars, twColourKeyRepos, spacingKeyRepos, withSpacingKeys, withRadius, comboHero, businessBy, corpus }) } catch (e) { console.error('suggestions module missing or failed:', e.message) }

// ───────── report ─────────
const reasonRows = Object.entries(summary.skipReasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v])
const date = summary.generatedAt.slice(0, 10)
const selectedN = summary.candidatesConsidered - skipped.filter(x => /^(no licence|licence not|not selected)/.test(x.reason)).length
const onlyPkg = corpus.filter(r => r.evidence.designFilesParsed === 0 && r.evidence.componentFilesNamed === 0).length
const md = []
md.push(`# GitHub design corpus — report

Generated ${date} by \`scripts/github-design-corpus.mjs\` and \`scripts/github-design-corpus-report.mjs\`. Data: \`corpus.jsonl\` (one line per analysed repo), \`skipped.jsonl\`, \`summary.json\`. Every number below is computed from those files.

## 1. How many repos

${table([
  ['Target', '1,000 analysed repos'],
  ['Requested (distinct repos found by the GitHub search API)', summary.candidatesFound.toLocaleString('en-US')],
  ['Licensed and selected for analysis (round-robin across searches, cap 5,500)', selectedN.toLocaleString('en-US')],
  ['Skipped (total, with reasons below)', summary.skippedTotal.toLocaleString('en-US')],
  ['Repo file trees fetched', summary.treesFetched.toLocaleString('en-US')],
  ['**Analysed** (at least one config, style, package or named-component fact extracted)', `**${N.toLocaleString('en-US')}**`],
  ['of which with at least one colour/font/theme file parsed', withDesignFiles.toLocaleString('en-US')],
  ['of which with component names read from the file tree', withComponents.toLocaleString('en-US')],
], ['Stage', 'Repos'])}

Target of 1,000 analysed repos: **${N >= 1000 ? `met (${N.toLocaleString('en-US')})` : `NOT met — the true number is ${N.toLocaleString('en-US')}`}**.

Skip reasons:

${table(reasonRows, ['Reason', 'Repos'])}

Analysed repos by star band (GitHub stars at collection time):

${table(bandCount.map(([l, c]) => [l, c, pct(c)]), ['Stars', 'Repos', 'Share'])}

Licences of the analysed repos: ${top(licences, 12).map(([k, v]) => `${k} ${v}`).join(', ')}.

## 2. How the data was collected

- Source: GitHub REST API (search + git trees) with an authenticated token, plus \`raw.githubusercontent.com\` for small files. Searches were topic queries (${'design-system, tailwindcss, shadcn, ui-kit, landing-page, nextjs, react-native, expo, admin-dashboard, saas, ecommerce, portfolio, restaurant, clinic, healthcare, law-firm, fintech and others'}) and keyword queries (dental clinic, law firm, restaurant, ecommerce, fintech dashboard, portfolio, SaaS landing page, hospital, real estate, agency, banking app, food delivery, booking, medical app), each split into four star bands (20–49, 50–199, 200–999, 1,000+) and read to at most three pages of 100 results, public, not forks, not archived, pushed after 1 Jan 2022.
- Collection runs that hit the network: ${(summary.runs || []).map((r, i) => `run ${i + 1}: ${r.network.toLocaleString('en-US')} requests in about ${Math.round(r.elapsedSec / 60)} min`).join('; ') || 'none recorded'}. Runs 1 and 2 used earlier settings (a candidate cap that stopped collection inside the first few topics); run 3 read every query, and everything cached by runs 1 and 2 was reused. Latest run: ${summary.runStats.network.toLocaleString('en-US')} network requests, ${summary.runStats.cacheHits.toLocaleString('en-US')} cache hits (a pure re-run from cache that reproduced the same corpus.jsonl byte for byte).
- Selection: the search pool was larger than the analysis cap, so licensed candidates were taken round-robin across the searches (highest stars first within each search) until 5,500 were selected; the rest are listed in skipped.jsonl as "not selected". This tilts the analysed set toward higher-star repos (see the star-band table).
- Search rate limit (30 requests/minute) respected with a 2.3 s gap; every API and file response is cached on disk (\`.cache/github-design-corpus/\`, git-ignored), so a re-run makes no network calls.
- Per repo, only small files were read: \`package.json\`, tailwind config, shadcn \`components.json\`, up to four global/theme CSS files, up to three theme/token/colour files, the top 3,000 characters of the README, and Next.js layout files (for font names only; the layout file itself is not stored). Repo file trees were reduced to file names before caching.
- **No component source code was copied or stored.** Component categories come from file and folder *names* only.
- Licence policy: repos with no declared licence, or an SPDX id of NOASSERTION/OTHER, or a non-commercial/no-derivatives/source-available licence (BUSL, Elastic, SSPL, CC-BY-NC, CC-BY-ND, PolyForm, Commons Clause) were skipped. What is kept is aggregate facts (token names, font names, counts), not code.

## 3. Findings

All shares are of the ${N.toLocaleString('en-US')} analysed repos unless a different denominator is stated.

### 3.1 Fonts

${reposWithFonts.toLocaleString('en-US')} repos (${pct(reposWithFonts)}) had at least one detectable non-system font (from next/font, Google Fonts links, CSS \`font-family\`, Tailwind \`fontFamily\`, \`@fontsource\` packages). System-font stacks that start with system-ui, -apple-system, Segoe UI, Helvetica, Arial and similar were not counted as fonts.

Most common individual fonts (share of all analysed repos):

${rankTable(new Map(top(fontRepos, 15).map(([k, v]) => [canon.get(k) || k, v])), 15, 'Font')}

Most common font pairings (unordered; counted only for the ${pairable.toLocaleString('en-US')} repos that declare exactly 2 or 3 distinct fonts):

${table(top(pairRepos, 12).map(([k, v]) => [display(k), v, pct(v, pairable)]), ['Pairing', 'Repos', `Share of ${pairable}`])}

Pairings that do not include a monospace/code font:

${table(top(nonMonoPairs, 10).map(([k, v]) => [display(k), v, pct(v, pairable)]), ['Pairing', 'Repos', `Share of ${pairable}`])}

### 3.2 Colour

- ${withPrimary.length.toLocaleString('en-US')} repos (${pct(withPrimary.length)}) define a parseable \`--primary\` (or \`--color-primary\`) token. Their primary hue family: ${top(hueCount, 10).map(([k, v]) => `${k} ${v} (${pct(v, withPrimary.length)})`).join(', ')}. "neutral" means very low saturation, or very dark/light with low saturation, so black/white/grey primaries land there.
- ${withTheme.length.toLocaleString('en-US')} repos define a parseable \`--background\`; default theme: ${top(themeCount, 3).map(([k, v]) => `${k} ${v} (${pct(v, withTheme.length)})`).join(', ')}.
- ${shadcnVars.toLocaleString('en-US')} repos (${pct(shadcnVars)}) define the shadcn-style core token set (background, foreground, primary, muted, accent).
- ${darkMode.toLocaleString('en-US')} repos (${pct(darkMode)}) show a dark-mode mechanism (Tailwind \`darkMode\` or a \`.dark\` / \`prefers-color-scheme: dark\` block in the parsed CSS).
- Median number of colour custom properties per repo (repos with at least one): ${median(colourCounts)}.

Most common hex values in design files (up to 8 per repo; includes framework default values):

${rankTable(new Map(top(hexRepos, 12)), 12, 'Hex')}

Most common CSS custom-property (token) names:

${rankTable(new Map(top(tokenNameRepos, 25)), 25, 'Token')}

Most common Tailwind colour keys (\`theme.colors\` / \`extend.colors\`):

${rankTable(new Map(top(twColourKeyRepos, 15)), 15, 'Colour key')}

### 3.3 Radius, spacing and shadow scales

- ${withRadius.toLocaleString('en-US')} repos (${pct(withRadius)}) expose at least one radius value (CSS \`--radius*\`, Tailwind \`borderRadius\` or theme file). Most common values: ${top(radiusRepos, 8).map(([k, v]) => `${k} (${v})`).join(', ')}.
- Tailwind \`borderRadius\` keys most used: ${top(radiusKeyRepos, 8).map(([k, v]) => `${k} (${v})`).join(', ') || 'none found'}.
- ${withSpacingKeys.toLocaleString('en-US')} repos (${pct(withSpacingKeys)}) override the Tailwind spacing scale. Keys most used: ${top(spacingKeyRepos, 10).map(([k, v]) => `${k} (${v})`).join(', ') || 'none found'}.
- ${withShadow.toLocaleString('en-US')} repos (${pct(withShadow)}) define custom \`boxShadow\` keys. Most used: ${top(shadowKeyRepos, 8).map(([k, v]) => `${k} (${v})`).join(', ') || 'none found'}.

### 3.4 Component categories (from file/folder names under components/, ui/, sections/, screens/, layouts/, blocks/)

${withComponents.toLocaleString('en-US')} repos had at least one named component file; shares below use all ${N.toLocaleString('en-US')} analysed repos as denominator.

${rankTable(comp, 25, 'UI component category')}

### 3.5 Layout patterns (inferred from file names only)

Navigation:

${rankTable(nav, 8, 'Navigation pattern')}

Landing-page sections:

${rankTable(sect, 20, 'Section')}

Hero: ${withHero.toLocaleString('en-US')} repos (${pct(withHero)}) have a file or folder named hero. Of those named with a recognisable variant (${withHeroVariant.toLocaleString('en-US')} repos):

${heroRepos.size ? rankTable(heroRepos, 8, 'Hero variant') : '_No hero variants could be read from file names._'}

App layouts / screens:

${rankTable(appl, 9, 'App layout')}

### 3.6 Stack signals (from package.json)

- Frameworks: ${top(frameworks, 8).map(([k, v]) => `${k} ${v}`).join(', ')}.
- Tailwind: ${top(twVer, 4).map(([k, v]) => `${k} ${v}`).join(', ')}.
- shadcn \`components.json\` present: ${[...shadcnStyle.values()].reduce((a, b) => a + b, 0)} repos; style: ${top(shadcnStyle, 4).map(([k, v]) => `${k} ${v}`).join(', ')}; base colour: ${top(shadcnBase, 6).map(([k, v]) => `${k} ${v}`).join(', ')}.
- UI / motion libraries: ${top(uiLibs, 14).map(([k, v]) => `${k} ${v}`).join(', ')}.

### 3.7 Business types (keyword match on repo name, description and topics)

${rankTable(business, 14, 'Type')}

A repo can match several types. "unclassified" means no keyword matched.

### 3.8 Which searches found the analysed repos

A repo is listed under every query that returned it, so shares add up to more than 100%. Top 15 queries by analysed repos:

${rankTable(sources, 15, 'Search (topic: or kw:)')}

${sources.size} distinct topic/keyword searches contributed at least one analysed repo.

## 4. Ten specific suggestions for WyberAi

These are suggestions only. \`src/lib/design-directions.ts\` and \`src/lib/wyber-ui-kit.ts\` were NOT edited. Each cites the corpus numbers it rests on; no third-party code was used or is proposed to be copied.

${SUGGESTIONS.map((s, i) => `${i + 1}. **${s.title}** — ${s.body}`).join('\n')}

## 5. What was NOT done

- No code analysis: component source was never read or stored. Component and layout findings come from file and folder names, so they show what exists, not how it looks or whether it is good.
- No visual rendering, screenshots or rankings of how good any design is. Star counts are popularity, not design quality.
- Palettes are token values found in config/CSS only. Repos that set colours inside component code, Sass partials not matching the file-name filter, or CSS-in-JS were under-counted. Hex counts include framework defaults (for example Tailwind's own palette) and therefore overstate those colours.
- Font detection reads config, CSS and Next.js layout files only; fonts set elsewhere are missed. A stack starting with a system font was treated as "no font".
- Only the first definition of each CSS variable was used (normally the light theme). Dark-theme palettes were not extracted.
- ${onlyPkg.toLocaleString('en-US')} analysed repos contributed only package.json facts (no style, font or component-name data); the 'analysed' count includes them, and the two subset counts in section 1 show the stricter numbers.
- Licence information is GitHub's detected SPDX id from the search API; licence files were not read or verified by hand.
- ${(skipped.filter(x => /^not selected/.test(x.reason)).length).toLocaleString('en-US')} licensed candidates were found but not analysed because of the 5,500 analysis cap.
- Business type is a keyword guess from the repo name, description and topics, not a verified classification. ${pct(bizN('unclassified'))} of repos matched no keyword.
- Layout pattern counts depend on naming conventions; a repo with a hero folder named \`top-banner\` is invisible to this analysis.
- GraphQL was not used (REST only). Only the default branch of each repo was read, at collection time (${date}). Monorepo \`package.json\` files were read to depth 3 only.
- ${truncated} analysed repos had a truncated GitHub file tree (very large repos); their component counts are partial.
- The search API returns at most 1,000 results per query, so the candidate pool is a large sample of design-forward public repos, not all of GitHub. The corpus is therefore not a statistically random sample of GitHub.
- No claim is made about repos beyond the ${N.toLocaleString('en-US')} listed in \`corpus.jsonl\`.

## 6. Sentence the founder may print

> WyberAi analysed ${N.toLocaleString('en-US')} public, open-licensed GitHub repositories (design tokens, fonts and component names) to study how modern web and mobile interfaces are built.

Do not print "our design system is built from these repos" or "learned from" claims until the suggestions in section 4 are actually implemented in design-directions.ts and wyber-ui-kit.ts; today the corpus is evidence and a to-do list, not yet shipped design-system content. The sentence above says only what was done.
`)
fs.writeFileSync(path.join(DIR, 'REPORT.md'), md.join('\n'))
console.log(`REPORT.md written: ${N} analysed repos, ${SUGGESTIONS.length} suggestions`)
