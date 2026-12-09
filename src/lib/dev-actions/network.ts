// The actions that look at the live published address, and the dependency lookup.
// Every request here goes to the address WyberAi published for the project (read from our own records, never from the
// request), or to the public OSV database. Requests are ordinary GETs with short timeouts and a hard cap on their number.
import { lookup } from 'node:dns/promises'
import { scanFileForSecrets } from '../security-scan'
import { finish, fileText, type ActionContext, type ActionResult, type Finding } from './types'
import { trafficCodeFindings } from './static-checks'

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

export const MAX_REQUESTS = 30

/** Apps published by WyberAi live under these hosts. Headers, cookies and error pages there belong to the platform, not to the app. */
export const PLATFORM_HOSTS = new Set(['wyberai.com', 'www.wyberai.com'])
const PLATFORM_OWNED = /^(hdr-|version-header|no-https-redirect|cors-|cookie-flags|error-leak)/
const TIMEOUT_MS = 8000
const UA = 'WyberAi-Check/1.0 (+https://wyberai.com/docs/developers)'

// ── Address safety ───────────────────────────────────────────────────────────

const PRIVATE_V4 = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./]
export function isPrivateAddress(ip: string): boolean {
  if (ip.includes(':')) return /^(::1?$|fc|fd|fe80)/i.test(ip) || /^::ffff:/i.test(ip) && isPrivateAddress(ip.replace(/^::ffff:/i, ''))
  return PRIVATE_V4.some(r => r.test(ip))
}

export type Resolver = (host: string) => Promise<string[]>
const defaultResolver: Resolver = async host => (await lookup(host, { all: true })).map(a => a.address)

/** Only https addresses that point at the public internet. Throws a plain message otherwise. */
export async function assertPublicHttps(raw: string, resolve: Resolver = defaultResolver): Promise<URL> {
  let url: URL
  try { url = new URL(raw) } catch { throw new Error('The published address is not a valid web address.') }
  if (url.protocol !== 'https:') throw new Error('Only https addresses can be checked.')
  if (url.username || url.password) throw new Error('The address must not contain a login.')
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(url.hostname)) throw new Error('That address is not on the public internet.')
  if (/^[\d.]+$/.test(url.hostname) || url.hostname.includes(':')) throw new Error('Check by name, not by number.')
  const ips = await resolve(url.hostname)
  if (!ips.length || ips.some(isPrivateAddress)) throw new Error('That address does not point at the public internet.')
  return url
}

class Budget {
  used = 0
  constructor(private readonly fetcher: Fetcher) {}
  async get(url: string, init: RequestInit = {}): Promise<Response | null> {
    if (this.used >= MAX_REQUESTS) return null
    this.used++
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    try {
      return await this.fetcher(url, { ...init, redirect: init.redirect ?? 'manual', signal: ctl.signal, headers: { 'user-agent': UA, ...(init.headers as Record<string, string> | undefined) } })
    } catch { return null } finally { clearTimeout(timer) }
  }
}

async function bodyOf(res: Response | null, max = 600_000): Promise<string> {
  if (!res) return ''
  try { return (await res.text()).slice(0, max) } catch { return '' }
}

// ── Attack my app ────────────────────────────────────────────────────────────

const EXPOSED: { path: string; test: (body: string, type: string) => boolean; title: string; severity: Finding['severity']; fix: string }[] = [
  { path: '/.env', test: b => /^[A-Z][A-Z0-9_]*\s*=\s*\S+/m.test(b) && !/<html/i.test(b), title: 'An .env file can be downloaded', severity: 'critical', fix: 'Remove it from the project and replace every key that was in it.' },
  { path: '/.env.local', test: b => /^[A-Z][A-Z0-9_]*\s*=\s*\S+/m.test(b) && !/<html/i.test(b), title: 'An .env.local file can be downloaded', severity: 'critical', fix: 'Remove it from the project and replace every key that was in it.' },
  { path: '/.git/config', test: b => /\[core\]/.test(b) && !/<html/i.test(b), title: 'Your git settings can be downloaded', severity: 'high', fix: 'Do not publish the .git folder.' },
  { path: '/.git/HEAD', test: b => /^ref:\s*refs\//.test(b.trim()), title: 'Your git history can be downloaded', severity: 'high', fix: 'Do not publish the .git folder.' },
  { path: '/package.json', test: (b, t) => /json/.test(t) && /"(dependencies|scripts|name)"\s*:/.test(b), title: 'package.json can be downloaded', severity: 'low', fix: 'Not a leak by itself, but it tells an attacker exactly which versions to target.' },
  { path: '/.DS_Store', test: (b, t) => !/html/.test(t) && b.startsWith('\u0000\u0000\u0000\u0001Bud1'), title: 'A .DS_Store file can be downloaded', severity: 'low', fix: 'Remove it. It lists your folder contents.' },
  { path: '/backup.zip', test: (_b, t) => /zip|octet-stream/.test(t), title: 'A backup.zip can be downloaded', severity: 'high', fix: 'Remove backups from the published project.' },
  { path: '/config.json', test: (b, t) => /json/.test(t) && /(secret|password|apikey|api_key|token)/i.test(b), title: 'config.json with secret-looking names can be downloaded', severity: 'high', fix: 'Keep settings with secrets on the server.' },
]

const HEADERS: { name: string; test?: (v: string) => boolean; severity: Finding['severity']; title: string; fix: string }[] = [
  { name: 'strict-transport-security', severity: 'medium', title: 'No HSTS header', fix: 'Send Strict-Transport-Security so browsers always use https.' },
  { name: 'x-content-type-options', test: v => /nosniff/i.test(v), severity: 'low', title: 'No X-Content-Type-Options: nosniff', fix: 'Add the header so browsers do not guess file types.' },
  { name: 'referrer-policy', severity: 'low', title: 'No Referrer-Policy', fix: 'Add Referrer-Policy: strict-origin-when-cross-origin.' },
  { name: 'permissions-policy', severity: 'low', title: 'No Permissions-Policy', fix: 'Add a Permissions-Policy to switch off camera, microphone and location unless you use them.' },
]

export interface AttackProbe { fetcher?: Fetcher; resolve?: Resolver }

export async function attackMyApp(ctx: ActionContext, probe: AttackProbe = {}): Promise<ActionResult> {
  if (!ctx.publishedUrl) throw new Error('Publish the project first, so there is a live address to check.')
  const base = await assertPublicHttps(ctx.publishedUrl, probe.resolve)
  const net = new Budget(probe.fetcher ?? ((u, i) => fetch(u, i)))
  const findings: Finding[] = []
  const passed: string[] = []
  const origin = base.origin
  const rootPath = base.pathname.replace(/\/+$/, '')
  const onPlatform = PLATFORM_HOSTS.has(base.hostname)

  const home = await net.get(base.href, { redirect: 'follow' })
  if (!home) throw new Error('The published address did not answer. Open it in a browser to make sure it is up, then run this again.')
  const homeBody = await bodyOf(home)
  const h = (name: string) => home.headers.get(name) ?? ''

  // Always the site root (the platform serves every published app from one domain, so these are about the platform edge too).
  for (const spec of HEADERS) {
    const v = h(spec.name)
    if (!v || (spec.test && !spec.test(v))) findings.push({ id: `hdr-${spec.name}`, severity: spec.severity, title: spec.title, detail: 'A missing header is a missing safety net, not a break-in.', fix: spec.fix })
  }
  const csp = h('content-security-policy')
  if (!csp) findings.push({ id: 'hdr-csp', severity: 'medium', title: 'No Content-Security-Policy', detail: 'Without one, a cross-site scripting bug can load anything an attacker wants.', fix: 'Add a Content-Security-Policy that lists the places your app loads from.' })
  else if (/frame-ancestors\s+\*/.test(csp)) findings.push({ id: 'hdr-frame', severity: 'low', title: 'Any website may put this app in a frame', detail: 'That allows click-jacking, where a hidden frame tricks someone into clicking.', fix: 'Set frame-ancestors to your own address if the app does not need to be embedded.' })
  if (!findings.some(f => f.id.startsWith('hdr-'))) passed.push('Security headers are present')
  const server = h('server') + ' ' + h('x-powered-by')
  if (/\d+\.\d+/.test(server)) findings.push({ id: 'version-header', severity: 'low', title: 'The server names its software version', detail: `The response says: ${server.trim().slice(0, 80)}.`, fix: 'Hide the version so attackers cannot look up its known bugs.' })

  // http to https
  const plain = await net.get(origin.replace('https:', 'http:') + base.pathname, { redirect: 'manual' })
  if (plain) {
    const loc = plain.headers.get('location') ?? ''
    if (plain.status >= 300 && plain.status < 400 && loc.startsWith('https:')) passed.push('http redirects to https')
    else if (plain.status === 200) findings.push({ id: 'no-https-redirect', severity: 'medium', title: 'The plain http address serves the app without redirecting', detail: 'People who type the address without https stay unprotected.', fix: 'Redirect every http request to https.' })
  }

  // Exposed files, checked at the site root and at the app path. Single-page apps answer "200 and the home page" for anything, so a hit only counts when the body looks like the real file.
  const exposed = new Set<string>()
  for (const e of EXPOSED) {
    for (const prefix of onPlatform ? [rootPath] : rootPath ? [rootPath, ''] : ['']) {
      const res = await net.get(origin + prefix + e.path)
      if (!res || res.status !== 200) continue
      const body = await bodyOf(res, 20_000)
      if (e.test(body, res.headers.get('content-type') ?? '') && !exposed.has(e.path)) {
        exposed.add(e.path)
        findings.push({ id: `exposed-${e.path}`, severity: e.severity, title: e.title, where: prefix + e.path, detail: 'Anyone can request it, no sign-in needed.', fix: e.fix })
      }
    }
  }
  if (!exposed.size) passed.push('No .env, .git, backup or config files are downloadable')

  let bundleSecrets = 0
  // Keys written into the page itself (a published app is usually one file with its code inline).
  for (const name of scanFileForSecrets(homeBody)) { bundleSecrets++; findings.push({ id: 'bundle-secret', severity: 'critical', title: `${name} is inside the page every visitor downloads`, where: base.pathname || '/', detail: 'Anyone can view the page source and copy it.', fix: 'Replace the key, move the call to a server route, and republish.' }) }

  // (declared above the inline scan)
  // Scripts the page loads: keys inside, and source maps.
  const scripts = [...homeBody.matchAll(/<script[^>]+src\s*=\s*["']([^"']+\.m?js[^"']*)["']/gi)].map(m => m[1]).slice(0, 4)
  let mapsOpen = 0
  for (const s of scripts) {
    let u: URL
    try { u = new URL(s, base.href) } catch { continue }
    if (u.origin !== base.origin) continue
    const res = await net.get(u.href)
    const text = await bodyOf(res, 2_500_000)
    for (const name of scanFileForSecrets(text)) { bundleSecrets++; findings.push({ id: 'bundle-secret', severity: 'critical', title: `${name} is inside the code every visitor downloads`, where: u.pathname, detail: 'Anyone can open the browser tools and copy it.', fix: 'Replace the key, move the call to a server route, and republish.' }) }
    const map = await net.get(u.href + '.map')
    if (map && map.status === 200) {
      const mt = await bodyOf(map, 4000)
      if (/"sources(Content)?"\s*:/.test(mt)) { mapsOpen++; findings.push({ id: 'source-map', severity: 'low', title: 'Source maps are public', where: u.pathname + '.map', detail: 'They let anyone read your original, unminified code.', fix: 'Turn off source maps for production builds unless you want them public.' }) }
    }
  }
  if (!bundleSecrets) passed.push(`The page${scripts.length ? ` and ${scripts.length} script file${scripts.length === 1 ? '' : 's'}` : ''} contain no keys with a known format`)
  if (scripts.length && !mapsOpen) passed.push('Source maps are not public')

  // Cross-origin rules
  const cors = await net.get(base.href, { headers: { origin: 'https://attacker.example' }, redirect: 'follow' })
  if (cors) {
    const allow = cors.headers.get('access-control-allow-origin') ?? ''
    const creds = (cors.headers.get('access-control-allow-credentials') ?? '').toLowerCase() === 'true'
    if (allow === 'https://attacker.example' && creds) findings.push({ id: 'cors-reflect-creds', severity: 'high', title: 'Any website can read this app\'s responses as the signed-in user', detail: 'The server echoes back any origin and allows credentials.', fix: 'Allow only your own origins.' })
    else if (allow === '*') findings.push({ id: 'cors-wildcard', severity: 'low', title: 'Cross-origin requests are allowed from anywhere', detail: 'Fine for a public page. Not fine if any response carries private data.', fix: 'Allow only your own origins on private routes.' })
    else passed.push('Other websites are not given cross-origin access')
  }

  // Cookies on the home response
  const cookies = home.headers.get('set-cookie')
  if (cookies) {
    const bad = cookies.split(/,(?=\s*[A-Za-z0-9_.-]+=)/).filter(c => !/;\s*secure/i.test(c) || !/;\s*httponly/i.test(c))
    if (bad.length) findings.push({ id: 'cookie-flags', severity: 'medium', title: 'A cookie is missing Secure or HttpOnly', detail: bad[0].split(';')[0].replace(/=.*/, '=…') + ' can be read by scripts or sent over plain http.', fix: 'Set Secure, HttpOnly and SameSite on every session cookie.' })
    else passed.push('Cookies set Secure and HttpOnly')
  }

  // Error pages
  const err = await net.get(origin + rootPath + '/__wyber_probe_' + Date.now() + '/..%00')
  const errBody = await bodyOf(err, 20_000)
  if (/\bat\s+\S+\s+\(.+:\d+:\d+\)|node_modules\/|Traceback \(most recent|SQLSTATE|stack trace/i.test(errBody)) findings.push({ id: 'error-leak', severity: 'medium', title: 'Error pages show internal details', detail: 'A stack trace or file path was returned for a bad request.', fix: 'Return a plain error page in production.' })
  else if (err) passed.push('Error pages do not show internal details')

  // Backend probe pointers
  if (/supabase\.co/.test(homeBody) || scripts.length) findings.push({ id: 'rls-pointer', severity: 'info', title: 'This tool does not test your database rules', detail: 'It does not log in or query your data. Use the row-level security scan, which tests them with the public key.', fix: 'Run the row-level security scan from the Security panel.' })

  if (onPlatform) {
    for (const f of findings) if (PLATFORM_OWNED.test(f.id)) { f.severity = 'info'; f.title = `Platform setting: ${f.title}`; f.fix = 'WyberAi sets this for every published app, so there is nothing to change in your project.' }
    passed.push('Headers, cookies and error pages are set by WyberAi for every published app, so they are listed for information only and do not change the score')
  }
  return finish('attack', 'Attack my app', findings.filter(f => f.severity !== 'info').length ? `${findings.filter(f => f.severity !== 'info').length} weakness${findings.filter(f => f.severity !== 'info').length === 1 ? '' : 'es'} an outsider could see from your live address.` : 'Nothing an outsider could use was found from your live address.', findings, passed, [
    'Anything behind a login: this never signs in or guesses passwords',
    'Your database rules (use the row-level security scan)',
    'Logic flaws such as one customer reading another\'s order',
    'Heavy traffic, brute force or any denial-of-service test',
    'A real penetration test by a person. This is a quick outside look, not an audit or a certificate',
  ], { extra: `Requests made: ${net.used} to ${base.hostname}.` })
}

// ── Can it take a crowd: live half ───────────────────────────────────────────

export interface LiveStats { ttfbMs: number[]; bytes: number; compressed: boolean; cacheControl: string; status: number }

export async function measureLive(url: string, probe: AttackProbe = {}): Promise<LiveStats | null> {
  const base = await assertPublicHttps(url, probe.resolve)
  const net = new Budget(probe.fetcher ?? ((u, i) => fetch(u, i)))
  const ttfb: number[] = []
  let last: Response | null = null
  let bytes = 0
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now()
    const res = await net.get(base.href, { redirect: 'follow', headers: { 'accept-encoding': 'gzip, br' } })
    if (!res) continue
    ttfb.push(Date.now() - t0)
    last = res
    if (i === 0) bytes = (await bodyOf(res, 3_000_000)).length
  }
  if (!last) return null
  return { ttfbMs: ttfb, bytes, compressed: /gzip|br|zstd/.test(last.headers.get('content-encoding') ?? ''), cacheControl: last.headers.get('cache-control') ?? '', status: last.status }
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0 }

export async function trafficReadiness(ctx: ActionContext, probe: AttackProbe = {}): Promise<ActionResult> {
  const { findings, passed, usesBrowserStorageOnly } = trafficCodeFindings(ctx.files)
  let live: LiveStats | null = null
  let liveNote = 'Not published yet, so response time and caching were not measured.'
  if (ctx.publishedUrl) {
    try {
      live = await measureLive(ctx.publishedUrl, probe)
      liveNote = live ? `Measured with 5 ordinary requests to ${new URL(ctx.publishedUrl).hostname}. This is not a load test.` : 'The address did not answer, so response time was not measured.'
    } catch (e) { liveNote = `Live measurement skipped: ${e instanceof Error ? e.message : 'could not reach the address'}` }
  }
  if (live) {
    const m = median(live.ttfbMs)
    if (m > 1500) findings.push({ id: 'slow-response', severity: 'high', title: `Slow to start responding (${m} ms median)`, detail: 'Under a crowd, slow responses stack up and visitors give up.', fix: 'Find what the first request waits for, such as a database call on every visit, and cache it.' })
    else if (m > 600) findings.push({ id: 'slow-response', severity: 'medium', title: `Response takes ${m} ms to start`, detail: 'Acceptable for one visitor. Slower than it should be when many arrive together.', fix: 'Cache what does not change between visits.' })
    else passed.push(`The first byte arrives in about ${m} ms`)
    if (live.bytes > 1_500_000) findings.push({ id: 'heavy-page', severity: 'medium', title: `The first page is ${(live.bytes / 1_000_000).toFixed(1)} MB`, detail: 'Every new visitor downloads it, which is slow on a phone connection.', fix: 'Compress images and load below-the-fold content later.' })
    if (!live.compressed && live.bytes > 50_000) findings.push({ id: 'no-compression', severity: 'low', title: 'The page is sent uncompressed', detail: 'It uses several times more bandwidth than it needs to.', fix: 'Enable gzip or brotli.' })
    if (/no-store|private/.test(live.cacheControl) || !live.cacheControl) findings.push({ id: 'not-cacheable', severity: 'medium', title: 'The page cannot be cached', detail: `Cache-Control says "${live.cacheControl || 'nothing'}", so every visit reaches the server and the database behind it. A crowd means that many database reads.`, fix: 'Allow a short shared cache (for example 60 seconds) for pages that are the same for everyone.' })
    else passed.push('The page can be cached')
  }
  const explain = [
    '## How a crowd affects this app',
    '',
    '- A published app is one page the visitor\'s browser runs. What breaks first is rarely the page itself. It is whatever the page calls: a database with a connection limit, an AI model with a quota, an email service with a daily cap.',
    usesBrowserStorageOnly ? '- This app keeps its data in each visitor\'s own browser, so it has no shared back end to overload. The trade-off is that nothing is shared between visitors.' : '- This app talks to a back end, so check the limits on your database plan. Free plans cap storage, connections and monthly active users.',
    '- WyberAi serves published apps from its own servers. One very popular app shares that capacity with every other app. If you expect a launch-day crowd, tell us beforehand.',
    '- This check reads the code and measures a handful of requests. Only a real load test, which you should run against a copy and never against a shared service, answers "how many at once".',
  ].join('\n')
  return finish('traffic-ready', 'Can it take a crowd?', findings.length ? `${findings.length} thing${findings.length === 1 ? '' : 's'} that may fail first when many people arrive.` : 'Nothing in the code or the live response is likely to fail first.', findings, passed, ['How many visitors it handles at once (that needs a real load test)', 'The limits on plans you have not told us about', liveNote], { extra: explain })
}

// ── Dependency audit ─────────────────────────────────────────────────────────

interface Pkg { name: string; version: string }
const clean = (v: string) => v.replace(/^[\^~>=<\s]+/, '').split(/\s/)[0]

export function readPackages(ctx: ActionContext): Pkg[] {
  try {
    const pkg = JSON.parse(fileText(ctx.files['package.json']))
    return Object.entries({ ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) }).map(([name, v]) => ({ name, version: clean(String(v)) })).filter(p => /^\d/.test(p.version))
  } catch { return [] }
}

export async function dependencyAudit(ctx: ActionContext, fetcher: Fetcher = (u, i) => fetch(u, i)): Promise<ActionResult> {
  const packages = readPackages(ctx)
  const findings: Finding[] = []
  const passed: string[] = []
  const notChecked = ['Packages that are not in package.json, such as scripts loaded from a CDN', 'Whether a flagged problem can actually be reached by your code', 'Licences']
  if (!fileText(ctx.files['package.json'])) return finish('deps-audit', 'Dependency audit', 'This project has no package.json, so there are no packages to check.', [], ['No package.json found'], notChecked, { score: false })
  let online = false
  if (packages.length) {
    try {
      const res = await fetcher('https://api.osv.dev/v1/querybatch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ queries: packages.slice(0, 200).map(p => ({ package: { name: p.name, ecosystem: 'npm' }, version: p.version })) }), signal: AbortSignal.timeout(15000) })
      if (res.ok) {
        online = true
        const data = await res.json() as { results?: { vulns?: { id: string }[] }[] }
        ;(data.results ?? []).forEach((r, i) => {
          const p = packages[i]
          const n = r.vulns?.length ?? 0
          if (p && n) findings.push({ id: `vuln-${p.name}`, severity: n >= 3 ? 'high' : 'medium', title: `${p.name}@${p.version} has ${n} known advisor${n === 1 ? 'y' : 'ies'}`, detail: `First listed: ${r.vulns![0].id}. Details at https://osv.dev/${r.vulns![0].id}.`, fix: 'Update to a patched version. Run npm audit fix, then test the app.' })
        })
      }
    } catch { /* offline: patterns only */ }
  }
  const risky: [RegExp, string][] = [[/^(request|node-uuid|left-pad)$/, 'is no longer maintained'], [/^(moment)$/, 'is in maintenance mode and large']]
  for (const p of packages) for (const [re, why] of risky) if (re.test(p.name)) findings.push({ id: `old-${p.name}`, severity: 'low', title: `${p.name} ${why}`, detail: 'It will not get new fixes.', fix: 'Move to a maintained alternative when convenient.' })
  const unpinned = Object.entries((() => { try { return JSON.parse(fileText(ctx.files['package.json'])).dependencies ?? {} } catch { return {} } })()).filter(([, v]) => v === '*' || v === 'latest')
  for (const [name] of unpinned) findings.push({ id: `unpinned-${name}`, severity: 'medium', title: `${name} is set to "latest" or "*"`, detail: 'A new release, or a hijacked one, installs without you choosing it.', fix: 'Pin a version range.' })
  if (online && !findings.length) passed.push(`${packages.length} package versions checked against the OSV database, none with a known advisory`)
  if (!online) notChecked.unshift('The vulnerability database could not be reached, so only risky patterns were checked')
  return finish('deps-audit', 'Dependency audit', online ? `${findings.length} dependency issue${findings.length === 1 ? '' : 's'} among ${packages.length} packages.` : 'Could not reach the vulnerability database. Risky patterns were checked.', findings, passed, notChecked)
}
