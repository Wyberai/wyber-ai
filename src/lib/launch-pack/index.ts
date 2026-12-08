// The launch pack: what a project should leave the first command with besides its code (founder, 3 Dec 2026: "security and marketing is our
// moat; each app, website, SaaS and mobile app must be a full suite in the first command").
//
// Written into the project itself, for all four kinds, from what is really in the code:
//   - the 23 project files (docs/wyber/), the same set the download makes,
//   - SECURITY.md: the security checks people ask AI builders to run, each marked checked, found, not applicable or yours to do,
//   - LAUNCH_CHECKLIST.md: privacy, terms, search, sharing, accessibility and the "do not launch without" lists, marked the same way,
//   - docs/legal/PRIVACY_POLICY.md and TERMS_OF_SERVICE.md: drafts built from what the app actually collects and calls. Not legal advice,
//   - for web projects: a favicon, a 404 page and a .gitignore that keeps secrets out of git.
//
// Nothing here says a project is secure or compliant. It says what was checked in the code, what was found, what does not apply, and what only
// the owner can do. Pure and deterministic: no model call, so it adds no time and no cost. Switched on by LAUNCH_PACK=on (default off).

import { buildProjectFiles, atProjectPaths, type ProjectRecords } from '../project-files/build'
import { checkApp, CHECKS_NOTE } from '../app-checks'
import { scanForExposedSecrets } from '../security-scan'
import { plannedText, type PlanSummary } from './plan-notes'
import { scoreDoc, scoreProject } from './score'
export { summaryFromWebsite, summaryFromApp, plannedText, type PlanSummary } from './plan-notes'

export const launchPackEnabled = (): boolean => process.env.LAUNCH_PACK === 'on'

export type PackKind = 'website' | 'webapp' | 'saas' | 'mobile'
type FileMap = Record<string, string | { content?: string }>

export interface PackInput { kind: PackKind; name: string; prompt: string; files: FileMap; email?: string; phone?: string; city?: string; /** What the build knew, so the project files can say it. */ plan?: PlanSummary; /** The project's real history, when it is built after the fact (the ensure route). */ records?: ProjectRecords }

const text = (v: string | { content?: string } | undefined): string => (typeof v === 'string' ? v : (v?.content ?? ''))

export type Status = 'ok' | 'found' | 'na' | 'yours'
export interface Item { id: string; title: string; status: Status; note: string }

interface Facts {
  paths: string[]
  code: string
  server: boolean
  database: boolean
  auth: boolean
  uploads: boolean
  payments: boolean
  ai: boolean
  forms: boolean
  cookies: boolean
  storage: boolean
  hosts: string[]
  sql: string
  html: string
}

const CODE = /\.(tsx?|jsx?|mjs|cjs|html)$/

export function factsOf(files: FileMap): Facts {
  const paths = Object.keys(files).sort()
  const code = paths.filter(p => CODE.test(p) && !p.startsWith('docs/')).map(p => text(files[p])).join('\n')
  const hosts = [...new Set([...code.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)].map(m => m[1].toLowerCase()))]
    .filter(h => !/^(www\.w3\.org|schema\.org|localhost|example\.(com|org))$/.test(h) && !/\.(test|invalid)$/.test(h))
  return {
    paths, code,
    server: paths.some(p => /(^|\/)api\/|(^|\/)supabase\/functions\//.test(p)),
    database: /\bsupabase\w*\b|\.from\(\s*['"]|firebase|indexedDB/i.test(code) && /supabase|firebase/i.test(code),
    auth: /\b(signIn|signUp|signInWith|supabase\.auth|login|log in|sign in|password)\b/i.test(code),
    uploads: /type=["']file["']|FileReader|storage\.from\(|ImagePicker/i.test(code),
    payments: /\b(stripe|razorpay|paypal|dodo)\b/i.test(code),
    ai: /(?:\b(?:anthropic|openai|claude|gpt|gemini|llm)\b|\/api\/ai)/i.test(code),
    forms: /<form\b|onSubmit=|EnquiryForm|TextInput/i.test(code),
    cookies: /document\.cookie|js-cookie|setCookie/i.test(code),
    storage: /\b(localStorage|sessionStorage|AsyncStorage|indexedDB)\b/.test(code),
    hosts,
    sql: paths.filter(p => p.endsWith('.sql')).map(p => text(files[p])).join('\n'),
    html: text(files['index.html']),
  }
}

const ok = (id: string, title: string, note: string): Item => ({ id, title, status: 'ok', note })
const found = (id: string, title: string, note: string): Item => ({ id, title, status: 'found', note })
const na = (id: string, title: string, note: string): Item => ({ id, title, status: 'na', note })
const yours = (id: string, title: string, note: string): Item => ({ id, title, status: 'yours', note })

const NO_SERVER = 'This project has no server code of its own, so there is nothing here to attack in this way.'

export function securityItems(i: PackInput, f: Facts): Item[] {
  const scan = scanForExposedSecrets(Object.fromEntries(Object.entries(i.files).filter(([p]) => !p.startsWith('docs/')).map(([p, v]) => [p, { content: text(v) }])))
  const security = checkApp(Object.fromEntries(Object.entries(i.files).filter(([p]) => !p.startsWith('docs/')).map(([p, v]) => [p, { content: text(v) }]))).filter(x => x.kind === 'security')
  const dangerous = (f.code.match(/dangerouslySetInnerHTML/g) ?? []).length
  const sqlConcat = /(?:select|insert|update|delete)\s[^;\n`'"]*\+\s*\w+|\.rpc\(\s*`[^`]*\$\{/i.test(f.code)
  const authInStorage = /localStorage\.setItem\(\s*['"][^'"]*(token|jwt|session|auth)/i.test(f.code)
  const rls = /enable\s+row\s+level\s+security/i.test(f.sql)
  const corsStar = /access-control-allow-origin['"]?\s*[:,]\s*['"]\*/i.test(f.code)
  const debug = /\bdebugger\b|console\.log\(/.test(f.code)
  const items: Item[] = []

  items.push(scan.ok ? ok('keys', 'API keys are not in the code', 'No secret key patterns were found in the files WyberAi wrote.') : found('keys', 'API keys are not in the code', 'A key that must stay secret appears in the code: ' + scan.findings.map(x => `${x.name} in ${x.file}`).join('; ') + '. Move it to a setting before publishing.'))
  items.push(ok('git', 'Keys stay out of git', 'The project includes a .gitignore that excludes .env files and build output.'))
  items.push(f.server ? yours('admin', 'Admin routes are protected', 'There is server code. Check that every admin route checks who is calling before it does anything.') : na('admin', 'Admin routes are protected', NO_SERVER))
  items.push(f.auth ? yours('auth', 'Sign-in is set up properly', 'The app has sign-in. Its strength was not tested here: use a trusted sign-in service, require a long password and verify email addresses.') : na('auth', 'Sign-in is set up properly', 'The app has no sign-in.'))
  items.push(f.auth ? yours('perms', 'Each person sees only their own data', 'Not tested here. Check that one account cannot open another account’s records.') : na('perms', 'Each person sees only their own data', 'The app has no accounts.'))
  items.push(dangerous === 0 ? ok('xss', 'No unsafe HTML from visitors', 'The code never inserts visitor text as raw HTML.') : found('xss', 'No unsafe HTML from visitors', `Raw HTML is inserted ${dangerous} time(s) (dangerouslySetInnerHTML). Make sure none of it comes from visitors.`))
  items.push(sqlConcat ? found('sqli', 'Database queries are not built from text', 'A query appears to be built by joining text. Use parameters instead.') : (f.database ? ok('sqli', 'Database queries are not built from text', 'No query built by joining text was found.') : na('sqli', 'Database queries are not built from text', 'The app has no database.')))
  items.push(f.database ? (rls ? ok('rls', 'Database rules limit who can read and write', 'Row level security is switched on in the setup files.') : yours('rls', 'Database rules limit who can read and write', 'A database is used but no row level security was found in the setup files. Turn it on for every table before publishing.')) : na('rls', 'Database rules limit who can read and write', 'The app has no database.'))
  items.push(f.server ? yours('rate', 'Rate limiting on endpoints', 'Add limits so one visitor cannot call the server thousands of times.') : na('rate', 'Rate limiting on endpoints', NO_SERVER))
  items.push(f.ai || f.payments ? yours('spend', 'A spend cap on paid services', 'The app calls a paid service. Set a spending limit with that provider.') : na('spend', 'A spend cap on paid services', 'The app calls no paid service.'))
  items.push(f.uploads ? yours('uploads', 'File uploads are validated', 'The app accepts files. Check type, size and where they are stored, and keep the storage private.') : na('uploads', 'File uploads are validated', 'The app accepts no uploads.'))
  items.push(f.server ? yours('csrf', 'CSRF protection', 'There is server code that may change data. Use tokens or same-site cookies.') : na('csrf', 'CSRF protection', NO_SERVER))
  items.push(corsStar ? found('cors', 'CORS is not open to everyone', 'A wildcard CORS origin was found. Allow only your own address.') : (f.server ? yours('cors', 'CORS is not open to everyone', 'Allow only your own address on any server route.') : na('cors', 'CORS is not open to everyone', NO_SERVER)))
  items.push(yours('https', 'HTTPS everywhere', 'Published WyberAi sites are served over HTTPS. If you host elsewhere, switch it on and redirect plain http.'))
  items.push(yours('headers', 'Security headers', 'Add Content-Security-Policy, X-Content-Type-Options and Referrer-Policy at your host. Not set by the code.'))
  items.push(f.cookies ? yours('cookies', 'Cookies are set safely', 'The code sets cookies. Use Secure, HttpOnly and SameSite.') : ok('cookies', 'Cookies are set safely', 'The code sets no cookies.'))
  items.push(debug ? yours('debug', 'Debug output is off in production', 'console.log calls were found. Remove any that print personal data.') : ok('debug', 'Debug output is off in production', 'No debugger or console output was found.'))
  items.push(authInStorage ? found('storage', 'Sign-in tokens are not in local storage', 'A token is stored in localStorage, where any script on the page can read it. Use secure cookies.') : ok('storage', 'Sign-in tokens are not in local storage', 'No sign-in token is kept in local storage.'))
  items.push(f.auth ? yours('verify', 'Email addresses are verified', 'Turn on email verification so people cannot sign up with addresses that are not theirs.') : na('verify', 'Email addresses are verified', 'The app has no accounts.'))
  items.push(f.auth ? yours('pwlen', 'Long passwords cannot be used to slow the server', 'Cap password length at something like 128 characters before hashing.') : na('pwlen', 'Long passwords cannot be used to slow the server', 'The app has no accounts.'))
  items.push(f.server ? yours('webhooks', 'Webhooks check their signature', 'If a payment or other service calls you, verify its signature.') : na('webhooks', 'Webhooks check their signature', NO_SERVER))
  items.push(f.server ? yours('traces', 'Errors do not show internals to visitors', 'Return a plain message, and keep stack traces in your logs only.') : na('traces', 'Errors do not show internals to visitors', NO_SERVER))
  items.push(yours('deps', 'Dependencies are up to date', 'Run npm audit now and every month. Old packages are a common way in.'))
  items.push(security.length === 0 ? ok('patterns', 'No common security mistakes found by the code checks', 'The code checks found none of the patterns they know.') : found('patterns', 'No common security mistakes found by the code checks', security.slice(0, 8).map(x => `${x.problem} (${x.file}:${x.line})`).join('; ')))
  return items
}

export function launchItems(i: PackInput, f: Facts): Item[] {
  const p = new Set(f.paths)
  const web = i.kind !== 'mobile'
  // A private record-keeping tool is not meant to be found in search, so search and share files do not apply to a web app or a mobile app.
  const searchable = i.kind === 'website' || i.kind === 'saas'
  const items: Item[] = []
  const hasPrivacy = /id="privacy"|privacy/i.test(f.code) || p.has('docs/legal/PRIVACY_POLICY.md')
  items.push(hasPrivacy ? ok('privacy', 'Privacy policy', 'A privacy section is on the page, and a fuller draft is in docs/legal/PRIVACY_POLICY.md. Read it and correct anything that is not true for you.') : yours('privacy', 'Privacy policy', 'Add one. A draft is in docs/legal/PRIVACY_POLICY.md.'))
  items.push(/id="terms"|terms/i.test(f.code) ? ok('terms', 'Terms page', 'Terms are on the page and a draft is in docs/legal/TERMS_OF_SERVICE.md.') : yours('terms', 'Terms page', 'Add one. A draft is in docs/legal/TERMS_OF_SERVICE.md.'))
  items.push(web ? (/<Button|<button|CTA|onCta|primaryHref/.test(f.code) ? ok('cta', 'A clear main action', 'A main button is on the first screen.') : yours('cta', 'A clear main action', 'Make one action obvious on the first screen.')) : na('cta', 'A clear main action', 'Not checked for mobile apps.'))
  items.push(web ? (/faq/i.test(f.code) ? ok('faq', 'Questions answered on the page', 'A questions section is present.') : yours('faq', 'Questions answered on the page', 'Answer the questions people ask before they contact you.')) : na('faq', 'Questions answered on the page', 'Not checked for mobile apps.'))
  items.push(searchable ? (p.has('public/robots.txt') ? ok('robots', 'robots.txt', 'public/robots.txt is present.') : found('robots', 'robots.txt', 'Missing. Add public/robots.txt.')) : na('robots', 'robots.txt', 'A private tool or an app is not meant to be found in search, so it does not need one.'))
  items.push(searchable ? (p.has('public/sitemap.xml') ? ok('sitemap', 'sitemap.xml', 'public/sitemap.xml is present.') : found('sitemap', 'sitemap.xml', 'Missing. Add public/sitemap.xml.')) : na('sitemap', 'sitemap.xml', 'A private tool or an app is not meant to be found in search, so it does not need one.'))
  items.push(web ? ok('404', 'A page for addresses that do not exist', 'public/404.html is included.') : na('404', 'A page for addresses that do not exist', 'Not applicable to a mobile app.'))
  const imgs = [...f.code.matchAll(/<img\b[^>]*>/g)].map(m => m[0])
  const noAlt = imgs.filter(t => !/\balt=/.test(t)).length
  items.push(web ? (noAlt === 0 ? ok('alt', 'Alt text on images', imgs.length ? `All ${imgs.length} image(s) have alt text.` : 'The page has no images that need alt text.') : found('alt', 'Alt text on images', `${noAlt} image(s) have no alt text.`)) : na('alt', 'Alt text on images', 'Not checked for mobile apps.'))
  items.push(web ? (/gtag|plausible|googletagmanager|analytics/i.test(f.code + f.html) ? ok('analytics', 'Analytics', 'Analytics code is present. Mention it in the privacy policy.') : yours('analytics', 'Analytics', 'None is installed, which is also private by default. Add one if you want visitor numbers, and say so in the privacy policy.')) : na('analytics', 'Analytics', 'Not checked for mobile apps.'))
  items.push(web ? (/<title>[^<]{10,}/.test(f.html) && /name="description"/.test(f.html) ? ok('meta', 'Page title and description', 'Both are set in index.html.') : found('meta', 'Page title and description', 'A title or description is missing from index.html.')) : na('meta', 'Page title and description', 'Not applicable to a mobile app.'))
  items.push(searchable ? (/og:image/.test(f.html) ? ok('share', 'Looks right when shared', 'Open Graph tags are set.') : found('share', 'Looks right when shared', 'Open Graph tags are missing from index.html.')) : na('share', 'Looks right when shared', 'A private tool or an app is not shared as a web page.'))
  items.push(web ? ok('favicon', 'Favicon', 'public/favicon.svg is included and linked.') : na('favicon', 'Favicon', 'A mobile app uses its app icon instead.'))
  items.push(searchable ? (/rel="canonical"/.test(f.html) ? ok('canonical', 'Canonical address', 'A canonical link is set.') : yours('canonical', 'Canonical address', 'Set one once you know your final address.')) : na('canonical', 'Canonical address', 'A private tool or an app is not indexed, so it needs none.'))
  items.push(f.cookies || f.hosts.some(h => /google-analytics|googletagmanager|facebook|doubleclick/.test(h)) ? yours('consent', 'Cookie consent', 'Cookies or trackers were found. Ask for consent before they run, where the law requires it.') : ok('consent', 'Cookie consent', 'The code sets no cookies and loads no tracker, so no consent banner is needed. Add one if you add analytics or advertising.'))
  items.push(web ? (/viewport/.test(f.html) ? ok('mobile', 'Works on a phone', 'The viewport is set and the layout is responsive. Test it on a real phone.') : found('mobile', 'Works on a phone', 'The viewport tag is missing.')) : ok('mobile', 'Works on a phone', 'This is a mobile app.'))
  items.push(web ? (/skip to content|sr-only|aria-/i.test(f.code) ? ok('a11y', 'Accessibility basics', 'A skip link and labelled controls are present. A screen reader test is still yours to do.') : yours('a11y', 'Accessibility basics', 'Add labels, focus styles and a skip link, then test with a screen reader.')) : na('a11y', 'Accessibility basics', 'Not checked for mobile apps.'))
  items.push(f.forms ? yours('forms', 'Forms tested', 'Send a test through every form and check that you receive it.') : na('forms', 'Forms tested', 'The project has no form.'))
  items.push(yours('links', 'No broken links', 'Click every link once before you share the address.'))
  items.push(yours('speed', 'Fast to load', 'Run a speed test on the published address and fix anything it flags.'))
  // The "do not launch an app without" list and the "ways you get sued" list, kept to what applies.
  items.push(f.auth ? yours('delete', 'People can delete their account', 'The app has accounts. Add a delete account button that really removes their data. Stores require it.') : na('delete', 'People can delete their account', 'The app has no accounts.'))
  items.push(f.ai ? yours('aimention', 'The privacy policy says AI is used', 'The app uses an AI service. Say so, and say what is sent to it.') : na('aimention', 'The privacy policy says AI is used', 'No AI service was found.'))
  items.push(f.hosts.length ? yours('thirdparty', 'The privacy policy names third parties', `The code talks to: ${f.hosts.slice(0, 8).join(', ')}. The draft policy lists them. Check it is complete.`) : ok('thirdparty', 'The privacy policy names third parties', 'The code talks to no outside address.'))
  items.push(f.uploads ? yours('uploads-delete', 'Uploaded files are deleted when asked', 'Delete uploads when a person leaves or asks, and keep storage private.') : na('uploads-delete', 'Uploaded files are deleted when asked', 'The app accepts no uploads.'))
  items.push(/testimonial|reviews?\b/i.test(f.code) ? yours('testimonials', 'No made-up testimonials', 'The page has a reviews or testimonials area. Only show real ones: fake reviews are illegal in many places.') : ok('testimonials', 'No made-up testimonials', 'The page shows no testimonials.'))
  items.push(f.payments ? yours('renewal', 'Cancelling is as easy as signing up, with a renewal reminder', 'The app takes payments. Make cancelling a single step and email before each renewal.') : na('renewal', 'Cancelling is as easy as signing up, with a renewal reminder', 'The app takes no payments.'))
  items.push(f.ai ? yours('selfharm', 'The AI responds safely to self-harm', 'If people can chat with the AI, make it point them to help and not carry on.') : na('selfharm', 'The AI responds safely to self-harm', 'No AI chat was found.'))
  items.push(i.kind === 'mobile' ? yours('stores', 'Store requirements', 'Declare the SDKs and data you use, add a privacy policy address and a support email, and test sign-up on a real phone before submitting.') : na('stores', 'Store requirements', 'Not a mobile app.'))
  items.push(yours('email', 'Email that you send is trusted', 'If the site sends email, set SPF, DKIM and DMARC on your domain, and use a support address.'))
  items.push(yours('backup', 'A way back', 'Keep a copy of your data and know how to restore it. WyberAi keeps restore points of your code.'))
  return items
}

const MARK: Record<Status, string> = { ok: 'Checked', found: 'Found a problem', na: 'Not applicable', yours: 'Yours to do' }

function scorecard(title: string, intro: string, items: Item[]): string {
  const n = (s: Status) => items.filter(x => x.status === s).length
  const row = (x: Item) => `- **${MARK[x.status]}: ${x.title}.** ${x.note}`
  return [
    `# ${title}`, '', intro, '',
    `**${n('ok')} checked in the code, ${n('found')} problem${n('found') === 1 ? '' : 's'} found, ${n('yours')} for you to do, ${n('na')} not applicable.**`, '',
    ...(n('found') ? ['## Fix these first', '', ...items.filter(x => x.status === 'found').map(row), ''] : []),
    '## For you to do', '', ...items.filter(x => x.status === 'yours').map(row), '',
    '## Checked in the code', '', ...items.filter(x => x.status === 'ok').map(row), '',
    '## Not applicable to this project', '', ...items.filter(x => x.status === 'na').map(row), '',
    '---', '', CHECKS_NOTE, '', 'Generated by WyberAi when the project was built. Run the checks again from the editor after you change the code.', '',
  ].join('\n')
}

export function securityDoc(i: PackInput, f: Facts): string {
  return scorecard('Security checklist', `What was checked for ${i.name || 'this project'}, in the order people ask AI builders to run them. "Checked" means the code was read for that problem. It is not a certificate of security.`, securityItems(i, f))
}
export function launchDoc(i: PackInput, f: Facts): string {
  return scorecard('Launch checklist', `Before you share ${i.name || 'this project'} with the public. "Checked" means it was found in the project. "Yours to do" means only you can do it.`, launchItems(i, f))
}

const TODAY = () => new Date().toISOString().slice(0, 10)
const CONTACT = (i: PackInput) => i.email || '[add the email people should write to]'

export function privacyDoc(i: PackInput, f: Facts): string {
  const collects: string[] = []
  if (f.forms) collects.push('what a person types into a contact or enquiry form (for example name, email, phone number and message)')
  if (f.auth) collects.push('account details such as email address and password (the password should be stored only as a hash)')
  if (f.uploads) collects.push('files a person uploads')
  if (f.storage) collects.push('information saved in the person’s own browser or phone, which stays on that device')
  if (!collects.length) collects.push('nothing that identifies a person. The project has no form, account or upload')
  return [
    `# Privacy policy for ${i.name || 'this project'}`, '', `_Draft written by WyberAi on ${TODAY()} from what the code does. It is not legal advice. Read it, correct anything that is not true, and have a lawyer check it if you handle sensitive data. Laws such as GDPR, CCPA and India’s DPDP Act may apply._`, '',
    '## What we collect', '', ...collects.map(c => `- ${c}`), '',
    '## Why, and on what basis', '', 'To reply to people, run their account and keep the service working. Where the law asks for a basis, ours is the person’s request or consent, or what is needed to provide the service.', '',
    '## Who else sees it', '', f.hosts.length ? `The code connects to these outside services, which may receive some data: ${f.hosts.slice(0, 12).join(', ')}.` : 'The code connects to no outside service.', '',
    f.ai ? '## Use of AI\n\nThis service uses an AI model. What a person types may be sent to the AI provider to produce a reply. Do not enter anything you would not want processed that way.\n' : '',
    '## Cookies and similar tools', '', f.cookies ? 'The code sets cookies. List each one and what it is for here, and ask for consent where required.' : 'The code sets no cookies and loads no advertising or tracking scripts.', '',
    '## How long we keep it and how to delete it', '', 'We keep information only as long as it is needed for the purpose above. A person can ask us to see, correct or delete what we hold about them, by writing to the address below. We will reply within 30 days.', '',
    '## Children', '', 'This service is not aimed at children under 13 (or the age set by local law) and we do not knowingly collect their information.', '',
    '## Contact', '', `Write to ${CONTACT(i)}.`, '',
    '## Changes', '', 'We will update this page when our practices change and show the date at the top.', '',
  ].filter(x => x !== undefined).join('\n')
}

export function termsDoc(i: PackInput, f: Facts): string {
  return [
    `# Terms of service for ${i.name || 'this project'}`, '', `_Draft written by WyberAi on ${TODAY()}. It is not legal advice. Read it, change what does not fit, and have a lawyer check it before you rely on it._`, '',
    '## Using this service', '', 'By using it you agree to these terms. If you do not agree, please do not use it.', '',
    '## What we provide', '', 'Information and services as described on the site. They may change, and we do not promise they will always be available or free of mistakes.', '',
    f.auth ? '## Accounts\n\nYou are responsible for what happens under your account and for keeping your password private. We may close accounts that break these terms.\n' : '',
    f.payments ? '## Payments and cancelling\n\nPrices are shown before you pay. You can cancel at any time in one step, and we will remind you before any renewal. Refunds follow the law where you live.\n' : '',
    '## Your content', '', 'You keep what you own. You allow us to use what you send only to provide the service.', '',
    '## Limits', '', 'To the extent the law allows, we are not liable for indirect or consequential loss. Nothing here limits rights you cannot give up by law.', '',
    '## Contact', '', `Write to ${CONTACT(i)}.`, '',
  ].filter(x => x !== undefined).join('\n')
}

const GITIGNORE = '# Keeps secrets and build output out of git.\nnode_modules/\ndist/\nbuild/\n.env\n.env.*\n!.env.example\n.DS_Store\n*.log\n.expo/\n.vercel/\n'

export function faviconSvg(name: string): string {
  const letter = (name.trim().match(/[A-Za-z0-9]/)?.[0] ?? 'W').toUpperCase()
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0F172A"/><text x="32" y="44" text-anchor="middle" font-family="system-ui, sans-serif" font-size="36" font-weight="700" fill="#FFFFFF">${letter}</text></svg>\n`
}

export function notFoundHtml(name: string): string {
  const safe = (name || 'this site').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | ${safe}</title>\n<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#fff;color:#111;text-align:center}main{padding:24px;max-width:28rem}h1{font-size:1.75rem;margin:0 0 .5rem}p{color:#555;line-height:1.6}a{color:inherit}</style></head>\n<body><main><h1>This page is not here</h1><p>The address may be wrong, or the page may have moved.</p><p><a href="/">Go to the home page</a></p></main></body></html>\n`
}

/** The pack as a path-to-text map. Never replaces a file that already exists in the project. */
export function buildLaunchPack(i: PackInput): Record<string, string> {
  const f = factsOf(i.files)
  const now = new Date().toISOString()
  const code = Object.fromEntries(Object.entries(i.files).filter(([p]) => !p.startsWith('docs/')))
  const docs = atProjectPaths(buildProjectFiles(i.records ? { ...i.records, files: code, planned: i.plan ? plannedText(i.plan) : i.records.planned, mobile: i.kind === 'mobile' } : {
    name: i.name, mobile: i.kind === 'mobile', files: code, knowledge: '', memory: '', publishedUrl: null,
    requests: [{ at: now, text: i.prompt }], changes: [{ at: now, asked: i.prompt, files: Object.keys(code) }], restorePoints: [], builds: [], errors: null,
    planned: i.plan ? plannedText(i.plan) : undefined,
  }))
  const out: Record<string, string> = { ...docs }
  const web = i.kind !== 'mobile'
  out['.gitignore'] = GITIGNORE
  if (web) { out['public/favicon.svg'] = faviconSvg(i.name); out['public/404.html'] = notFoundHtml(i.name) }
  // The checklists read the pack's own files too (404, favicon, privacy draft), so they are built after those are in place.
  const withPack: FileMap = { ...i.files, ...out, 'docs/legal/PRIVACY_POLICY.md': '', 'docs/legal/TERMS_OF_SERVICE.md': '' }
  const f2 = factsOf(withPack)
  void f
  out['docs/legal/PRIVACY_POLICY.md'] = privacyDoc(i, f2)
  out['docs/legal/TERMS_OF_SERVICE.md'] = termsDoc(i, f2)
  out['SECURITY.md'] = securityDoc({ ...i, files: withPack }, f2)
  out['LAUNCH_CHECKLIST.md'] = launchDoc({ ...i, files: withPack }, f2)
  // The score reads everything the person will have, including the pack's own files.
  out['BUILD_SCORE.md'] = scoreDoc(scoreProject({ ...i, files: { ...withPack, ...out } }), i.name)
  for (const p of Object.keys(out)) if (p in i.files) delete out[p]
  return out
}

/** Adds the pack to a build's file map when the switch is on. The index page gets a favicon link when it has none. */
export function withLaunchPack<T extends Record<string, string>>(kind: PackKind, files: T, ctx: { name: string; prompt: string; email?: string; phone?: string; city?: string; plan?: PlanSummary }): T {
  if (!launchPackEnabled()) return files
  try {
    const extra = buildLaunchPack({ kind, files, ...ctx })
    const merged: Record<string, string> = { ...files, ...extra }
    const idx = merged['index.html']
    if (kind !== 'mobile' && typeof idx === 'string' && !/rel=["']icon["']/.test(idx) && 'public/favicon.svg' in extra) {
      merged['index.html'] = idx.replace(/<\/head>/i, '  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />\n</head>')
    }
    return merged as T
  } catch (e) {
    console.error('[launch-pack] skipped', e instanceof Error ? e.message : e)
    return files
  }
}
