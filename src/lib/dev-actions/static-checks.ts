// The actions that read the project's files. Pure functions: files in, a report out. No network, no model.
import { hasNoContact } from '../site-contact'
import { scanFileForSecrets } from '../security-scan'
import { finish, fileText, type ActionContext, type ActionResult, type Finding, type ProjectFiles } from './types'

const CODE = /\.(tsx?|jsx?|mjs|cjs|vue|svelte|html)$/i
const STYLE = /\.(css|scss|html|tsx|jsx)$/i
const isNoise = (p: string) => /(^|\/)(node_modules|\.next|dist|build|docs\/wyber)\//.test(p) || /\.(test|spec)\.[jt]sx?$/.test(p)

export function codeFiles(files: ProjectFiles, re: RegExp = CODE): [string, string][] {
  return Object.entries(files || {}).filter(([p]) => re.test(p) && !isNoise(p)).map(([p, v]) => [p, fileText(v)] as [string, string])
}

const list = (paths: string[], n = 4) => paths.slice(0, n).join(', ') + (paths.length > n ? ` and ${paths.length - n} more` : '')
const NOT_A_CERTIFICATE = 'This reads the project files only. It is not a security audit or a certificate.'

function dedupe(findings: Finding[]): Finding[] {
  const seen = new Set<string>()
  return findings.filter(f => { const k = `${f.id}|${f.title}|${f.where}`; if (seen.has(k)) return false; seen.add(k); return true })
}

// ── Secrets sweep ────────────────────────────────────────────────────────────

export function secretsSweep(ctx: ActionContext): ActionResult {
  const findings: Finding[] = []
  const passed: string[] = []
  for (const [path, v] of Object.entries(ctx.files || {})) {
    if (/(^|\/)node_modules\//.test(path) || /\.(png|jpe?g|gif|webp|ico|woff2?)$/i.test(path)) continue
    const text = fileText(v)
    const isExample = /\.env\.(example|sample|template)$/i.test(path)
    if (!isExample && !/\.md$/i.test(path)) {
      for (const name of scanFileForSecrets(text)) {
        const inPublic = /(^|\/)public\//.test(path)
        findings.push({ id: 'secret-in-code', severity: 'critical', title: `${name} in the project`, where: path, detail: inPublic ? 'This file is in the public folder, so anyone who opens your site can read it.' : 'Anything in the code can end up in the browser or in a repository.', fix: 'Remove it from the code, store it as a secret in Settings, and replace the key with a new one if it was ever public.' })
      }
    }
    if (/(^|\/)\.env(\.(local|production|development))?$/i.test(path) && /^[A-Z0-9_]+[ \t]*=[ \t]*\S+/m.test(text)) {
      findings.push({ id: 'env-committed', severity: 'high', title: 'An .env file with values is part of the project', where: path, detail: 'Env files are meant to stay on your machine. If you download or push this project, the values go with it.', fix: 'Move the values to Settings, then leave only .env.example with empty values.' })
    }
    for (const m of text.matchAll(/\b((?:NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC)_[A-Z0-9_]*?(SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|TOKEN)[A-Z0-9_]*)\b/g)) {
      findings.push({ id: 'exposed-name', severity: m[2] === 'TOKEN' ? 'medium' : 'high', title: `${m[1]} is exposed to the browser by its name`, where: path, detail: 'Variables with this prefix are added to the code every visitor downloads.', fix: 'Keep the value on the server, without the public prefix, and call it from a server route.' })
    }
  }
  if (!findings.length) passed.push('No key formats, secret-named values or committed env files found in the project files')
  return finish('secrets-sweep', 'Secrets sweep', findings.length ? `${findings.length} place${findings.length === 1 ? '' : 's'} where a secret may be exposed.` : 'No exposed secrets found in your project files.', dedupe(findings), passed, ['Your git history if you pushed to GitHub earlier (a key removed today may still be in old commits)', 'Keys that do not match a known format', NOT_A_CERTIFICATE])
}

// ── Sign-in and access review ───────────────────────────────────────────────

const ROUTE_FILE = /(^|\/)(app\/api\/.+\/route|pages\/api\/.+|api\/.+|server\/.+|routes\/.+)\.(ts|js|mjs)$/
const WRITES = /export\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b|export\s+const\s+(POST|PUT|PATCH|DELETE)\b|\b(?:app|router)\.(post|put|patch|delete)\s*\(|req\.method\s*[=!]==?\s*['"](POST|PUT|PATCH|DELETE)/
const AUTH_SIGNS = /getUser\s*\(|auth\.getSession|getServerSession|getSession\s*\(|\bauth\s*\(\s*\)|currentUser|verifyToken|jwt\.verify|requireAuth|withAuth|isAuthenticated|req\.user|session\.user|authorization|clerk|supabase\.auth|verifyIdToken|passport\.|require(?:Admin|User|Owner|Session|Role|Login)\w*\s*\(|\bwith\w*Auth\w*\s*\(|verify\w*(?:Secret|Signature|Token)\w*\s*\(|CRON_SECRET|assert(?:Admin|User|Auth)\w*\s*\(|isAdmin\s*\(|headers\.get\(\s*['"]x-[\w-]*(?:secret|key|token)['"]/i
const OWNER_SIGNS = /user\.id|userId|user_id|auth\.uid|session\.user|owner_id|ownerId|req\.user/

export function authReview(ctx: ActionContext): ActionResult {
  const findings: Finding[] = []
  const passed: string[] = []
  const routes = codeFiles(ctx.files, /\.(ts|js|mjs)$/).filter(([p]) => ROUTE_FILE.test(p))
  for (const [path, text] of routes) {
    const writes = WRITES.test(text)
    const hasAuth = AUTH_SIGNS.test(text)
    if (/webhook/i.test(path)) continue
    if (writes && !hasAuth) {
      findings.push({ id: 'write-no-auth', severity: 'high', title: 'An endpoint that changes data does not check who is calling', where: path, detail: 'No sign-in check was found in this file, so anyone who knows the address may be able to call it.', fix: 'Check the signed-in user at the top of the handler and return 401 when there is none.' })
    }
    if (hasAuth && /\.from\(|findUnique|findFirst|where\s*:|WHERE\s/i.test(text) && /(params|searchParams|body|query)\b[^;\n]{0,60}\b(id|Id)\b/.test(text) && !OWNER_SIGNS.test(text)) {
      findings.push({ id: 'no-owner-check', severity: 'medium', title: 'Data is fetched by an id with no check that it belongs to the caller', where: path, detail: 'A signed-in user could change the id and read or change someone else\'s record.', fix: 'Add the owner to the query (user_id equals the signed-in user) or rely on row-level security.' })
    }
    if (/service_role|SERVICE_ROLE|createAdminClient|createServiceClient/.test(text) && !hasAuth) {
      findings.push({ id: 'admin-client-no-auth', severity: 'critical', title: 'Uses the all-access database key without checking who is calling', where: path, detail: 'The all-access key skips every row-level rule, so this endpoint is open to the whole database.', fix: 'Verify the user first, and scope every query to that user.' })
    }
  }
  const pages = codeFiles(ctx.files, /\.(tsx|jsx|vue|svelte)$/)
  // A page is often guarded somewhere else: by the project's middleware (or proxy) for a whole section, or by a layout above it.
  const MW_FILE = /(^|\/)(middleware|proxy)\.(ts|js|mjs)$/
  const mwGuarded = new Set<string>()
  for (const [mp, mt] of codeFiles(ctx.files, /\.(ts|js|mjs)$/)) {
    if (!MW_FILE.test(mp) || !/cookie|session|token|getUser|jwt|authorization/i.test(mt) || !/redirect|401|unauthor|NextResponse/i.test(mt)) continue
    for (const m of mt.matchAll(/["'`]\/([a-z0-9_-]+)/gi)) mwGuarded.add(m[1].toLowerCase())
  }
  const layouts = new Map(codeFiles(ctx.files, /\.(tsx|jsx)$/).filter(([p]) => /(^|\/)layout\.(tsx|jsx)$/.test(p)))
  const guardedElsewhere = (path: string): boolean => {
    for (const seg of path.toLowerCase().split('/')) if (mwGuarded.has(seg.replace(/^\(|\)$/g, ''))) return true
    const parts = path.split('/')
    for (let i = parts.length - 1; i > 0; i--) {
      const layout = layouts.get([...parts.slice(0, i), 'layout.tsx'].join('/')) ?? layouts.get([...parts.slice(0, i), 'layout.jsx'].join('/'))
      if (layout && (AUTH_SIGNS.test(layout) || /redirect\(|ProtectedRoute|RequireAuth/.test(layout))) return true
    }
    return false
  }
  for (const [path, text] of pages) {
    if (/localStorage\.getItem\(\s*['"][^'"]*(isAdmin|admin|role)[^'"]*['"]\s*\)/i.test(text)) {
      findings.push({ id: 'client-only-admin', severity: 'high', title: 'Who is an admin is decided in the browser', where: path, detail: 'A visitor can change what is stored in their own browser, so this protects nothing.', fix: 'Decide it on the server from the signed-in account, and enforce it in the database.' })
    }
    if (/(^|\/)(admin|dashboard)\b/i.test(path) && !AUTH_SIGNS.test(text) && !guardedElsewhere(path) && !/redirect\(|navigate\(|useAuth|useSession|useUser|ProtectedRoute|RequireAuth/.test(text)) {
      findings.push({ id: 'page-no-guard', severity: 'medium', title: 'A private-looking page has no sign-in guard', where: path, detail: 'No sign-in check or redirect was found in this page.', fix: 'Redirect signed-out visitors, and make sure the data it loads is protected on the server too.' })
    }
  }
  if (!routes.length) passed.push('No server routes in this project. Access then depends on your database rules, so run the row-level security scan')
  else if (!findings.some(f => f.id === 'write-no-auth' || f.id === 'admin-client-no-auth')) passed.push(`${routes.length} server route${routes.length === 1 ? '' : 's'} read, and every one that changes data has a sign-in check`)
  return finish('auth-review', 'Sign-in and access review', findings.length ? `${findings.length} place${findings.length === 1 ? '' : 's'} where access may be too open.` : 'No open routes found in the files read.', dedupe(findings), passed, ['Whether sign-in itself is strong (passwords, session length, two-factor)', 'Database row-level rules (use the row-level security scan for those)', 'Anything that happens only at run time', NOT_A_CERTIFICATE])
}

// ── Environment doctor ───────────────────────────────────────────────────────

const ENV_IGNORE = new Set(['NODE_ENV', 'MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL', 'PORT', 'VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'CI', 'NEXT_RUNTIME', 'TZ'])
const PUBLIC_PREFIX = /^(NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC)_/

export function envNames(files: ProjectFiles): Map<string, { files: Set<string>; client: boolean }> {
  const out = new Map<string, { files: Set<string>; client: boolean }>()
  for (const [path, text] of codeFiles(files)) {
    const client = /^\s*['"]use client['"]/m.test(text) || (/(^|\/)(components|src\/(components|pages|App))/.test(path) && !ROUTE_FILE.test(path))
    for (const m of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)|process\.env\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\]|import\.meta\.env\.([A-Z][A-Z0-9_]*)|Deno\.env\.get\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g)) {
      const name = m[1] || m[2] || m[3] || m[4]
      if (!name || ENV_IGNORE.has(name)) continue
      const e = out.get(name) ?? { files: new Set<string>(), client: false }
      e.files.add(path)
      if (client) e.client = true
      out.set(name, e)
    }
  }
  return out
}

export function envDoctor(ctx: ActionContext): ActionResult {
  const used = envNames(ctx.files)
  const example = fileText(ctx.files['.env.example'] ?? ctx.files['.env.sample'])
  // The project files we write keep their own list in docs/wyber, which counts as documented too.
  const listed = `${example}\n${fileText(ctx.files['docs/wyber/.env.example'])}`
  const documented = new Set([...listed.matchAll(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)[ \t]*=/gm)].map(m => m[1]))
  const findings: Finding[] = []
  const passed: string[] = []
  const missing: string[] = []
  for (const [name, info] of used) {
    if (!documented.has(name)) {
      missing.push(name)
      findings.push({ id: 'undocumented', severity: 'medium', title: `${name} is used but not listed in .env.example`, where: list([...info.files], 2), detail: 'Whoever runs this project next will not know they need it, and the app will fail when the value is missing.', fix: 'Add it to .env.example with an empty value. A corrected file is ready to save.' })
    }
    if (info.client && !PUBLIC_PREFIX.test(name)) {
      findings.push({ id: 'client-private', severity: 'medium', title: `${name} is read in browser code without a public prefix`, where: list([...info.files], 2), detail: 'The value will be empty in the browser, so that feature will silently fail.', fix: 'Move the read to a server route, or use a public prefix if the value is safe to share.' })
    }
    if (PUBLIC_PREFIX.test(name) && /(SECRET|PRIVATE|SERVICE_ROLE|PASSWORD)/.test(name)) {
      findings.push({ id: 'public-secret', severity: 'high', title: `${name} would be shipped to every visitor`, where: list([...info.files], 2), detail: 'The prefix publishes the value in the downloaded code.', fix: 'Rename it without the prefix and read it on the server.' })
    }
  }
  for (const name of documented) if (!used.has(name)) findings.push({ id: 'unused', severity: 'low', title: `${name} is in .env.example but never read`, detail: 'Harmless, but it confuses whoever sets the project up.', fix: 'Remove it from .env.example if it is not needed.' })
  if (used.size && !missing.length) passed.push(`All ${used.size} variables the code reads are listed in .env.example`)
  if (!used.size) passed.push('The code reads no environment variables')
  const files = missing.length ? { '.env.example': (example ? example.replace(/\s*$/, '\n') : '') + missing.map(n => `${n}=`).join('\n') + '\n' } : undefined
  const extra = used.size ? '## Variables the code reads\n\n' + [...used].map(([n, i]) => `- ${n}${documented.has(n) ? '' : ' (not documented)'}: ${list([...i.files], 3)}`).join('\n') : ''
  return finish('env-doctor', 'Environment doctor', `${used.size} variable${used.size === 1 ? '' : 's'} read by the code, ${missing.length} not documented.`, findings, passed, ['Whether the values you set are correct', 'Variables set only on the hosting side that the code does not read by name'], { files, extra })
}

// ── Accessibility ────────────────────────────────────────────────────────────

const tags = (text: string, name: string) => [...text.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map(m => m[0])
type Tally = Record<string, { paths: Set<string>; n: number }>
const bumper = (acc: Tally) => (k: string, path: string, n = 1) => { const a = (acc[k] ??= { paths: new Set(), n: 0 }); a.paths.add(path); a.n += n }

export function accessibilityCheck(ctx: ActionContext): ActionResult {
  const findings: Finding[] = []
  const acc: Tally = {}
  const bump = bumper(acc)
  for (const [path, text] of codeFiles(ctx.files)) {
    const noAlt = tags(text, 'img').filter(t => !/\balt\s*=/.test(t) && !/\{\.\.\./.test(t)).length
    if (noAlt) bump('img', path, noAlt)
    const fields = tags(text, '(?:input|textarea|select)').filter(t => !/type\s*=\s*["'](hidden|submit|button|checkbox|radio)["']/.test(t) && !/aria-label|aria-labelledby|\{\.\.\./.test(t))
    // A field whose id is the target of a label in the same file is labelled, however many field variants share that one label.
    const unlinked = fields.filter(t => { const id = /\bid\s*=\s*(\{[^}]*\}|"[^"]*"|'[^']*')/.exec(t)?.[1]; 
      if (!id) return true
      if (text.includes('htmlFor=' + id)) return false
      // The label may write out the value the field holds in a variable: const id = 'f-' + x, then htmlFor={'f-' + x}.
      const name = /^\{(\w+)\}$/.exec(id)?.[1]
      const value = name ? new RegExp(`const ${name} = ([^\\n;]+)`).exec(text)?.[1]?.trim() : undefined
      return !value || !text.includes(`htmlFor={${value}}`)
    })
    const labels = (text.match(/<label\b(?![^>]*htmlFor)/gi) ?? []).length
    if (unlinked.length > labels) bump('label', path, unlinked.length - labels)
    const iconButtons = [...text.matchAll(/<button\b([^>]*)>\s*<(svg|img|i)\b/gi)].filter(m => !/aria-label|title=/.test(m[1])).length
    if (iconButtons) bump('iconbtn', path, iconButtons)
    const clickable = [...text.matchAll(/<(div|span|li|p)\b([^>]*\bonClick\b[^>]*)>/g)].filter(m => !/role\s*=|tabIndex|onKeyDown|onKeyUp/.test(m[2])).length
    if (clickable) bump('clickdiv', path, clickable)
  }
  for (const [path, text] of codeFiles(ctx.files, STYLE)) {
    if (/outline\s*:\s*(none|0)\b/.test(text) && !/:focus-visible|focus-visible:|focus:ring|focus:outline|ring-/.test(text)) bump('outline', path)
  }
  const index = fileText(ctx.files['index.html'] ?? ctx.files['public/index.html'])
  if (index && !/<html\b[^>]*\blang\s*=/i.test(index)) bump('lang', 'index.html')
  const info: [string, Finding['severity'], string, string, string][] = [
    ['img', 'medium', 'Images without alt text', 'Screen readers read out the file name, and search engines learn nothing from the image.', 'Add alt text that says what the image shows, or alt="" if it is only decoration.'],
    ['label', 'high', 'Form fields that may have no label', 'People using a screen reader will not know what to type, and tapping the label will not focus the field.', 'Give each field a label or an aria-label.'],
    ['iconbtn', 'medium', 'Icon-only buttons with no name', 'A screen reader announces just "button".', 'Add aria-label to each icon-only button.'],
    ['clickdiv', 'medium', 'Clickable elements that are not buttons', 'They cannot be reached with the keyboard.', 'Use a real button or link, or add role, tabIndex and a key handler.'],
    ['outline', 'medium', 'Focus outline removed with nothing to replace it', 'Keyboard users cannot see where they are.', 'Style :focus-visible instead of removing the outline.'],
    ['lang', 'low', 'No page language set', 'Screen readers may pronounce the page in the wrong language.', 'Add lang="en" (or your language) to the html tag.'],
  ]
  const passed: string[] = []
  for (const [k, sev, title, detail, fix] of info) {
    const a = acc[k]
    if (a) findings.push({ id: `a11y-${k}`, severity: sev, title: `${title} (${a.n})`, where: list([...a.paths]), detail, fix })
  }
  if (!findings.length) passed.push('No missing alt text, unlabelled fields, unnamed icon buttons or removed focus outlines found')
  return finish('a11y', 'Accessibility check', findings.length ? `${findings.length} kind${findings.length === 1 ? '' : 's'} of accessibility problem found in the code.` : 'No common accessibility problems found in the code.', findings, passed, ['Colour contrast (needs the rendered page)', 'Screen reader and keyboard testing by a person', 'Heading order on pages built from data', 'Whether the app meets any legal accessibility standard'])
}

// ── Links and forms ──────────────────────────────────────────────────────────

export function routesIn(files: ProjectFiles): RegExp[] {
  const out: string[] = []
  const add = (r: string) => out.push(r.replace(/\/+$/, '') || '/')
  for (const p of Object.keys(files || {})) {
    let m = p.match(/(?:^|\/)app\/(.*?)\/?page\.(tsx|jsx|ts|js)$/)
    if (m) { add('/' + m[1].split('/').filter(s => !/^\(.*\)$/.test(s)).join('/')); continue }
    m = p.match(/(?:^|\/)pages\/(.+)\.(tsx|jsx|ts|js)$/)
    if (m && !/^(_app|_document|api\/)/.test(m[1])) add('/' + m[1].replace(/\/?index$/, ''))
  }
  for (const [, text] of codeFiles(files)) {
    for (const m of text.matchAll(/<Route\b[^>]*\bpath\s*=\s*["']([^"']+)["']/g)) add(m[1].startsWith('/') ? m[1] : '/' + m[1])
    for (const m of text.matchAll(/\bpath\s*:\s*["'](\/[^"']*)["']/g)) add(m[1])
  }
  return [...new Set(out)].map(r => new RegExp('^' + r.replace(/[.+?^${}()|\\]/g, '\\$&').replace(/\[\[?\.\.\.[^\]]+\]\]?/g, '.*').replace(/\[[^\]]+\]|:[A-Za-z_]+/g, '[^/]+').replace(/\*/g, '.*') + '/?$'))
}

export function linksAndForms(ctx: ActionContext): ActionResult {
  const findings: Finding[] = []
  const passed: string[] = []
  const acc: Tally = {}
  const bump = bumper(acc)
  const routes = routesIn(ctx.files)
  const dead = new Map<string, Set<string>>()
  for (const [path, text] of codeFiles(ctx.files)) {
    const hashLinks = (text.match(/\bhref\s*=\s*["']#?["']/g) ?? []).length
    if (hashLinks) bump('hash', path, hashLinks)
    if (/href\s*=\s*["']javascript:/i.test(text)) bump('jsurl', path)
    const blank = tags(text, 'a').filter(t => /target\s*=\s*["']_blank["']/.test(t) && !/rel\s*=\s*["'][^"']*noopener/.test(t) && /href\s*=\s*["']https?:/.test(t)).length
    if (blank) bump('blank', path, blank)
    const noAction = [...text.matchAll(/<button\b([^>]*)>/gi)].filter(m => !/onClick|onSubmit|type\s*=\s*["']submit["']|\{\.\.\.|asChild|disabled|formAction|onPress|@click|v-on:/.test(m[1])).length
    if (noAction) bump('btn', path, noAction)
    const forms = [...text.matchAll(/<form\b([^>]*)>/gi)].filter(m => !/onSubmit|action\s*=|\{\.\.\.|@submit|v-on:submit/.test(m[1])).length
    if (forms) bump('form', path, forms)
    if (routes.length) {
      for (const m of text.matchAll(/(?:<Link\b[^>]*\bhref|<a\b[^>]*\bhref|<NavLink\b[^>]*\bto|<Link\b[^>]*\bto|router\.push\()\s*=?\s*\(?\s*["'](\/[^"'#?]*)/g)) {
        const target = m[1].replace(/\/+$/, '') || '/'
        if (/^\/(api|_next|images?|assets|static|favicon)/.test(target) || /\.[a-z0-9]{2,5}$/i.test(target)) continue
        if (!routes.some(r => r.test(target)) && !(target in ctx.files) && !(target.slice(1) in ctx.files) && !(`public${target}` in ctx.files)) {
          if (!dead.has(target)) dead.set(target, new Set())
          dead.get(target)!.add(path)
        }
      }
    }
  }
  if (hasNoContact(ctx.files)) findings.push({ id: 'no-contact', severity: 'high', title: 'Visitors have no way to contact you', detail: 'The enquiry form and contact buttons stay hidden until your WhatsApp number or email is filled in.', fix: 'Add your WhatsApp number or email to the site details.' })
  for (const [target, paths] of dead) findings.push({ id: 'dead-route', severity: 'high', title: `Link to ${target}, which has no page`, where: list([...paths], 3), detail: 'Visitors who click it will see a 404.', fix: 'Create the page or point the link somewhere that exists.' })
  const map: [string, Finding['severity'], string, string, string][] = [
    ['hash', 'low', 'Links that go nowhere (href="#" or empty)', 'They look clickable and do nothing.', 'Point each at a real address, or make it a button.'],
    ['jsurl', 'medium', 'javascript: links', 'They break under strict security rules and are a known attack route.', 'Use a button with a click handler.'],
    ['blank', 'low', 'External links that open a new tab without rel="noopener"', 'The page you open can reach back to this one.', 'Add rel="noopener noreferrer".'],
    ['btn', 'medium', 'Buttons with no action', 'Nothing happens when they are pressed.', 'Give each an onClick, or make it a submit button inside a form.'],
    ['form', 'high', 'Forms that submit to nowhere', 'The visitor fills it in and nothing is sent.', 'Add a submit handler or an action address.'],
  ]
  for (const [k, sev, title, detail, fix] of map) { const a = acc[k]; if (a) findings.push({ id: `lf-${k}`, severity: sev, title: `${title} (${a.n})`, where: list([...a.paths]), detail, fix }) }
  if (!findings.length) passed.push('No dead links, empty handlers or forms without a submit were found')
  if (routes.length) passed.push(`${routes.length} page route${routes.length === 1 ? '' : 's'} found and compared with every internal link`)
  return finish('links-forms', 'Links and forms', findings.length ? `${findings.length} link or form problem${findings.length === 1 ? '' : 's'} found.` : 'No link or form problems found in the code.', findings, passed, ['Links built at run time from data', 'Whether external addresses still load', 'Whether a form\'s handler does the right thing once it runs', ...(routes.length ? [] : ['Internal links (no page routes could be read from this project)'])])
}

// ── Phone and tablet fit ─────────────────────────────────────────────────────

export function responsiveCheck(ctx: ActionContext): ActionResult {
  const findings: Finding[] = []
  const passed: string[] = []
  const html = ctx.files['index.html'] ?? ctx.files['public/index.html']
  if (html !== undefined && !/<meta[^>]+name\s*=\s*["']viewport["']/i.test(fileText(html))) findings.push({ id: 'no-viewport', severity: 'high', title: 'No viewport tag', where: 'index.html', detail: 'Phones show the page zoomed out as a tiny desktop site.', fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the head.' })
  let queries = 0
  const wide = new Set<string>(); const tiny = new Set<string>(); const vw = new Set<string>()
  for (const [path, text] of codeFiles(ctx.files, STYLE)) {
    queries += (text.match(/@media\b|\b(?:sm|md|lg|xl):[a-z]|useMediaQuery|matchMedia|@container/g) ?? []).length
    for (const m of text.matchAll(/(?:^|[^-\w])width\s*:\s*(\d{3,4})px|\bw-\[(\d{3,4})px\]|(?:^|[^-\w])width\s*:\s*['"]?(\d{3,4})(?:px)?['"]?\s*[,}]/g)) if (Number(m[1] || m[2] || m[3]) > 480) wide.add(path)
    for (const m of text.matchAll(/font-size\s*:\s*(\d+)px|\btext-\[(\d+)px\]|fontSize\s*:\s*(\d+)\b/g)) { const n = Number(m[1] || m[2] || m[3]); if (n > 0 && n < 12) tiny.add(path) }
    if (/\b100vw\b|\bw-screen\b/.test(text)) vw.add(path)
  }
  const hasStyles = codeFiles(ctx.files, STYLE).length > 0
  // A phone app (React Native, Expo) has no media queries or CSS widths: those rules are for web pages and would only raise false alarms.
  const native = /["']react-native["']|["']expo["']|from\s+["']expo[\w/-]*["']/.test(fileText(ctx.files['package.json']) + codeFiles(ctx.files, STYLE).map(([, t]) => t.slice(0, 3000)).join('\n'))
  if (!native && hasStyles && queries === 0) findings.push({ id: 'no-breakpoints', severity: 'high', title: 'No small-screen rules anywhere', detail: 'There are no media queries or responsive classes, so the layout is the same on a phone as on a desktop.', fix: 'Add responsive rules for narrow screens, for example stacking columns under 640px.' })
  if (!native && wide.size) findings.push({ id: 'fixed-wide', severity: 'medium', title: 'Fixed widths wider than a phone screen', where: list([...wide]), detail: 'A phone is about 360 to 430 pixels wide, so these can force sideways scrolling.', fix: 'Use max-width with width: 100%, or percentages, instead of a fixed width.' })
  if (tiny.size) findings.push({ id: 'tiny-text', severity: 'low', title: 'Text smaller than 12px', where: list([...tiny]), detail: 'Hard to read on a phone.', fix: 'Use 14px or more for body text.' })
  if (!native && vw.size) findings.push({ id: 'vw', severity: 'low', title: '100vw or w-screen used', where: list([...vw]), detail: 'It includes the scrollbar width and often causes a small sideways scroll.', fix: 'Use width: 100% instead.' })
  if (!findings.length) passed.push('A viewport tag, small-screen rules and no oversized fixed widths were found')
  return finish('responsive', 'Phone and tablet fit', findings.length ? `${findings.length} thing${findings.length === 1 ? '' : 's'} that may not fit a small screen.` : 'No small-screen problems found in the code.', findings, passed, ['How it actually looks (this reads code, it does not render the page)', 'Tap target sizes', 'Anything set only through a component library\'s own styles'])
}

// ── Can it take a crowd (code half) ──────────────────────────────────────────

const RATE_SIGNS = /rateLimit|ratelimit|Ratelimit|limiter|upstash|throttle|too many requests|429/i
const AI_CALL = /anthropic|openai|generativelanguage|api\.groq|replicate|api\.mistral|gemini/i

export function trafficCodeFindings(files: ProjectFiles): { findings: Finding[]; passed: string[]; usesBrowserStorageOnly: boolean } {
  const findings: Finding[] = []
  const passed: string[] = []
  const all = codeFiles(files)
  const joined = all.map(([, t]) => t).join('\n')
  const hasBackend = /supabase|createClient\(|fetch\(\s*['"`]\/?api\/|firebase|prisma|mongoose|axios|wybercloud/i.test(joined)
  const usesStorage = /localStorage|indexedDB|sessionStorage/.test(joined)
  const usesBrowserStorageOnly = usesStorage && !hasBackend
  if (usesBrowserStorageOnly) findings.push({ id: 'browser-data', severity: 'medium', title: 'All data lives in each visitor\'s own browser', detail: 'A crowd will not slow this down, but nobody shares anything: one visitor cannot see another\'s data and nothing is kept if they clear their browser.', fix: 'Connect a Supabase database if visitors need shared or saved data.' })
  const unbounded = all.filter(([, t]) => /\.from\(\s*['"][^'"]+['"]\s*\)\s*\.select\(\s*(?:['"`]\*?['"`])?\s*\)(?!\s*\.(limit|range|single|maybeSingle|eq|in|match)\()/.test(t.replace(/\n\s*/g, ' ')) || /findMany\(\s*\)/.test(t) || /SELECT\s+\*\s+FROM\s+\w+\s*(?:;|`|'|")/i.test(t)).map(([p]) => p)
  if (unbounded.length) findings.push({ id: 'unbounded-query', severity: 'high', title: 'Queries that read a whole table', where: list(unbounded), detail: 'This is fine with 50 rows and slow or expensive with 50,000, and every visitor triggers it.', fix: 'Add .limit() or paging, and select only the columns the screen shows.' })
  const loopQueries = all.filter(([, t]) => /for\s*\([^)]*\)\s*\{[^}]{0,200}await\s+[^;]*(\.from\(|fetch\()/.test(t) || /\.map\(\s*async[^)]*\)\s*=>[^}]{0,200}(\.from\(|fetch\()/.test(t)).map(([p]) => p)
  if (loopQueries.length) findings.push({ id: 'n-plus-one', severity: 'medium', title: 'A query or request inside a loop', where: list(loopQueries), detail: 'One screen can fire dozens of requests, and each visitor multiplies that.', fix: 'Fetch everything in one query, with a join or an "in" filter.' })
  const polling = all.filter(([, t]) => { const m = t.match(/setInterval\(([\s\S]{0,300}?),\s*(\d{1,4})\s*\)/); return !!m && /fetch|\.from\(|refetch/.test(m[1]) && Number(m[2]) < 5000 }).map(([p]) => p)
  if (polling.length) findings.push({ id: 'fast-polling', severity: 'medium', title: 'Asks the server for updates more than once every 5 seconds', where: list(polling), detail: '1,000 open tabs at that rate is hundreds of requests a second from one page.', fix: 'Poll every 30 seconds or more, or use realtime subscriptions.' })
  const subs = all.filter(([, t]) => /\.subscribe\(/.test(t) && !/removeChannel|unsubscribe|\.close\(\)/.test(t)).map(([p]) => p)
  if (subs.length) findings.push({ id: 'no-unsubscribe', severity: 'medium', title: 'Realtime subscription that is never closed', where: list(subs), detail: 'Connections pile up as people move around, and database plans cap them.', fix: 'Remove the channel when the component unmounts.' })
  const routes = all.filter(([p]) => ROUTE_FILE.test(p))
  const aiNoLimit = routes.filter(([, t]) => AI_CALL.test(t) && !RATE_SIGNS.test(t)).map(([p]) => p)
  if (aiNoLimit.length) findings.push({ id: 'ai-no-limit', severity: 'high', title: 'An endpoint that calls an AI model has no rate limit', where: list(aiNoLimit), detail: 'Anyone can call it in a loop and run up your AI bill, and a crowd can exhaust your quota.', fix: 'Limit calls per user or address, and require sign-in.' })
  const writesNoLimit = routes.filter(([p, t]) => WRITES.test(t) && !RATE_SIGNS.test(t) && !AI_CALL.test(t) && !/webhook/i.test(p)).map(([p]) => p)
  if (writesNoLimit.length) findings.push({ id: 'writes-no-limit', severity: 'medium', title: 'Endpoints that write data have no rate limit', where: list(writesNoLimit), detail: 'A script can fill your database or send thousands of emails.', fix: 'Add a per-user and per-address limit.' })
  const bigInline = all.filter(([, t]) => /data:image\/[a-z]+;base64,[A-Za-z0-9+/=]{100000,}/.test(t)).map(([p]) => p)
  if (bigInline.length) findings.push({ id: 'inline-images', severity: 'medium', title: 'Large images embedded in the code', where: list(bigInline), detail: 'Every visitor downloads them with the page and they cannot be cached on their own.', fix: 'Upload them as image files and link to them.' })
  const imgs = all.reduce((n, [, t]) => n + tags(t, 'img').length, 0)
  const lazy = all.reduce((n, [, t]) => n + tags(t, 'img').filter(x => /loading\s*=\s*["']lazy["']/.test(x)).length, 0)
  if (imgs > 8 && lazy === 0) findings.push({ id: 'no-lazy', severity: 'low', title: `${imgs} images and none load lazily`, detail: 'Every image downloads before the page feels ready, which is slow on phones.', fix: 'Add loading="lazy" to images below the first screen.' })
  if (!findings.some(f => f.severity === 'high')) passed.push('No whole-table reads or unprotected AI endpoints found in the code')
  return { findings, passed, usesBrowserStorageOnly }
}

// ── Running cost estimate ────────────────────────────────────────────────────

interface Service { name: string; test: RegExp; at100: string; at1000: string; at10000: string; note: string }
const SERVICES: Service[] = [
  { name: 'Database (Supabase or WyberCloud)', test: /supabase|wybercloud|prisma|postgres/i, at100: 'free tier', at1000: 'free tier, close to its limits', at10000: 'about $25 a month for a paid plan, more if usage is heavy', note: 'The free tier has caps on storage, connections and monthly users. Check the current limits on the provider\'s pricing page.' },
  { name: 'AI model calls', test: AI_CALL, at100: 'a few dollars', at1000: 'tens of dollars', at10000: 'hundreds of dollars or more', note: 'Cost grows with each message and its length. Without a per-user limit one visitor can spend a lot.' },
  { name: 'Email sending (Resend, SendGrid and similar)', test: /resend|sendgrid|nodemailer|postmark|mailgun/i, at100: 'free tier', at1000: 'free tier or about $20 a month', at10000: 'about $20 to $90 a month', note: 'Depends on how many emails each visitor triggers.' },
  { name: 'Payments (Stripe, Razorpay)', test: /stripe|razorpay|paddle|lemonsqueezy/i, at100: 'a percentage of each sale only', at1000: 'a percentage of each sale only', at10000: 'a percentage of each sale only', note: 'No monthly fee from the processor for basic use. The percentage is set by the provider and your country.' },
  { name: 'File and image storage', test: /storage\.from|\bs3\b|cloudinary|uploadthing|\br2\b/i, at100: 'free tier', at1000: 'free tier or a few dollars', at10000: 'a few to tens of dollars', note: 'Grows with the size of what people upload and how often it is downloaded.' },
]

export function costEstimate(ctx: ActionContext): ActionResult {
  const joined = codeFiles(ctx.files).map(([, t]) => t).join('\n') + '\n' + fileText(ctx.files['package.json'])
  const used = SERVICES.filter(s => s.test.test(joined))
  const findings: Finding[] = []
  if (used.some(s => s.name.startsWith('AI model')) && !RATE_SIGNS.test(joined)) findings.push({ id: 'ai-cost-open', severity: 'high', title: 'AI cost has no ceiling', detail: 'The code calls an AI model and has no rate limit, so the bill depends on how many calls anyone makes.', fix: 'Add a per-user daily limit before you share the link widely.' })
  for (const s of used) findings.push({ id: `cost-${findings.length}`, severity: 'info', title: s.name, detail: `Per month at 100 visitors: ${s.at100}. At 1,000: ${s.at1000}. At 10,000: ${s.at10000}. ${s.note}` })
  const table = used.length
    ? ['## Rough monthly cost by visitors per month', '', '| Service | 100 | 1,000 | 10,000 |', '| --- | --- | --- | --- |', ...used.map(s => `| ${s.name} | ${s.at100} | ${s.at1000} | ${s.at10000} |`), '', '## Notes', '', ...used.map(s => `- ${s.name}: ${s.note}`), '- Hosting your published app is included with WyberAi.'].join('\n')
    : 'No paid or capped services were found in the code. Hosting a published app is included with WyberAi.'
  return finish('cost-estimate', 'Running cost estimate', `${used.length} paid or capped service${used.length === 1 ? '' : 's'} found in the code, with a rough range at three traffic levels.`, findings, [], ['Real prices today (these are ranges, so check each provider\'s page)', 'Your own domain, your time, taxes and currency conversion', 'Traffic that behaves differently from the guess'], { score: false, extra: table })
}
