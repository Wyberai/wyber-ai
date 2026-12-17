// "Is it ready to take to market?" as one number, with what is missing and what to add next.
// It is built only from the free checks that read the project's own files (the same ones the paid Actions use), so it costs
// nothing and updates as the project changes. It cannot see a live payment, the real server or real customers: those are
// listed as not checked, so a high number is never read as a certificate.

import { businessReadiness } from '@/lib/dev-actions/business-ready'
import { paymentsReadiness } from '@/lib/dev-actions/payments-ready'
import { dataReadiness } from '@/lib/dev-actions/data-ready'
import { accessibilityCheck, authReview, envDoctor, linksAndForms, secretsSweep } from '@/lib/dev-actions/static-checks'
import { runSecurityBeastScan } from '@/lib/security-beast-scan'
import { SEVERITY_WEIGHT, fileText, type ActionContext, type Finding, type ProjectFiles, type Severity } from '@/lib/dev-actions/types'

export type Kind = 'website' | 'app' | 'saas' | 'mobile'
export type AreaId = 'live' | 'found' | 'trust' | 'contact' | 'money' | 'data' | 'safety' | 'quality' | 'setup' | 'growth' | 'identity' | 'assets' | 'listing' | 'crash'

export interface Item { id: string; area: AreaId; severity: Severity; title: string; detail: string; fix?: string }
export interface Area { id: AreaId; label: string; weight: number; score: number; items: Item[]; passed: string[] }
export interface NextStep { id: string; label: string; why: string; ask: string }
export interface Readiness {
  kind: Kind
  percent: number
  verdict: 'not-ready' | 'almost' | 'ready'
  headline: string
  areas: Area[]
  /** What stands in the way, most important first. */
  missing: Item[]
  /** Good additions the project does not have yet. */
  next: NextStep[]
  notChecked: string[]
}

export const AREA_LABEL: Record<AreaId, string> = {
  live: 'It is online', found: 'People can find it', trust: 'People can trust it', contact: 'People can reach you', money: 'You can be paid', data: 'Records are kept and private',
  safety: 'It is safe', quality: 'It works well', setup: 'Settings are in place', growth: 'It can grow', identity: 'App identity', assets: 'Icon and screens', listing: 'Store listing', crash: 'You hear about crashes',
}

// How much each part counts, by kind. A part that does not apply to this project (nothing to pay for, nothing collected) is left out and the rest are scaled up.
const WEIGHTS: Record<Kind, Partial<Record<AreaId, number>>> = {
  website: { live: 10, found: 20, trust: 12, contact: 20, quality: 12, safety: 8, growth: 18 },
  app: { live: 10, found: 5, trust: 10, contact: 8, money: 12, data: 20, safety: 18, quality: 10, setup: 7 },
  saas: { live: 8, found: 5, trust: 12, contact: 8, money: 16, data: 18, safety: 16, quality: 9, setup: 8 },
  mobile: { identity: 16, assets: 12, listing: 16, data: 16, safety: 16, quality: 12, crash: 6, money: 6 },
}

const cap = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
// One serious finding takes about half of a part away; a critical one takes all of it.
const PENALTY = 3.5
const scoreOf = (items: Item[]) => cap(100 - PENALTY * items.reduce((n, i) => n + SEVERITY_WEIGHT[i.severity], 0))

const BUSINESS_AREA: Record<string, AreaId> = {
  'not-published': 'live', 'weak-title': 'found', 'no-description': 'found',
  'no-privacy': 'trust', 'no-refund-terms': 'trust', 'no-terms': 'trust',
  'no-contact': 'contact', 'placeholder-contact': 'contact',
  'cannot-pay': 'money', 'records-lost': 'data', 'records-open': 'data',
}
const toItem = (f: Finding, area: AreaId): Item => ({ id: f.id, area, severity: f.severity, title: f.title, detail: f.detail, fix: f.fix })

export const sellsSomething = (all: string, files: ProjectFiles) =>
  /\b(price|checkout|add to cart|buy now|subscribe|subscription|per month|\/mo\b|razorpay|stripe|upi|dodo)\b/i.test(all) || !!fileText(files['app-functions.json'])
export const collectsSomething = (all: string) => /<form[\s>]|<input[\s>]|<textarea[\s>]|useState\(\s*\[\s*\]\s*\)|localStorage|supabase|from\(['"]/i.test(all)

const codeText = (files: ProjectFiles) => Object.entries(files).filter(([p]) => /\.(tsx?|jsx?|html|json|ts|js)$/.test(p) && !/node_modules|wyber-ui|wyber-sections|wyber-immersive/.test(p)).map(([, v]) => fileText(v)).join('\n')

// ── Things a good project could have next, found by looking for them in the code ─────────────────────────────────────
const NEXT: Record<Kind, { id: string; label: string; why: string; have: RegExp; ask: string }[]> = {
  website: [
    { id: 'analytics', label: 'See who visits', why: 'You cannot improve what you cannot see.', have: /gtag\(|googletagmanager|plausible|wyber-analytics|analytics/i, ask: 'Add visitor analytics to my site and tell me how to read it.' },
    { id: 'leads', label: 'Catch enquiries', why: 'A form or WhatsApp button turns a visit into a customer.', have: /<form[\s>]|wa\.me|api\.whatsapp\.com/i, ask: 'Add an enquiry form that sends me the message, and a WhatsApp button.' },
    { id: 'reviews', label: 'Show what customers say', why: 'People trust other people before they trust you.', have: /testimonial|reviews?|what (our )?(customers|clients) say/i, ask: 'Add a section with customer reviews.' },
    { id: 'share', label: 'Look good when shared', why: 'A picture and title appear when the link is sent on WhatsApp.', have: /og:image|og:title/i, ask: 'Add share preview tags (title, description, image) for WhatsApp and social media.' },
    { id: 'blog', label: 'Write for Google', why: 'Useful pages bring free visitors over time.', have: /blog|articles?|\/news/i, ask: 'Add a small blog or updates section with a first post.' },
    { id: 'lang', label: 'Speak your customers\' language', why: 'Many customers prefer Hindi, Marathi or another language.', have: /hreflang|i18n|translations?|lang=/i, ask: 'Add a language switch for my main customer languages.' },
  ],
  app: [
    { id: 'login', label: 'Sign-in for each person', why: 'Their data stays theirs and works on any device.', have: /signIn|sign in|login|supabase\.auth|auth\./i, ask: 'Add sign-in so each person keeps their own data.' },
    { id: 'export', label: 'Export their data', why: 'People trust apps that let them take their data out.', have: /csv|export|download/i, ask: 'Add an export to CSV button for the main list.' },
    { id: 'notify', label: 'Reminders and notifications', why: 'Bring people back at the right moment.', have: /notification|reminder|sendEmail|whatsapp/i, ask: 'Add reminders by email or WhatsApp for what is due.' },
    { id: 'analytics', label: 'See how it is used', why: 'Know which screens people use and where they stop.', have: /gtag\(|googletagmanager|plausible|wyber-analytics|track\(/i, ask: 'Add usage analytics for the main actions.' },
  ],
  saas: [
    { id: 'billing', label: 'Plans and billing', why: 'Income needs a way to charge.', have: /subscription|billing|plans?|checkout|razorpay|stripe|dodo/i, ask: 'Add plans and a billing page with a payment provider.' },
    { id: 'onboarding', label: 'A first-run guide', why: 'People who finish setup stay.', have: /onboarding|getting started|welcome|checklist/i, ask: 'Add a short first-run checklist for new users.' },
    { id: 'team', label: 'Teams and roles', why: 'Businesses need more than one login.', have: /team|invite|roles?|members/i, ask: 'Add team members with owner and staff roles.' },
    { id: 'emails', label: 'Email notifications', why: 'Receipts, invites and reminders keep people informed.', have: /sendEmail|resend|nodemailer|email/i, ask: 'Add transactional emails: welcome, invoice and reminders.' },
    { id: 'support', label: 'A help and contact page', why: 'Support questions go somewhere other than your phone.', have: /help|support|faq|contact/i, ask: 'Add a help page with common questions and a contact form.' },
    { id: 'analytics', label: 'Product analytics', why: 'See activation, retention and where people drop.', have: /gtag\(|googletagmanager|plausible|wyber-analytics|track\(/i, ask: 'Add product analytics for sign-up, activation and key actions.' },
  ],
  mobile: [
    { id: 'push', label: 'Push notifications', why: 'Bring people back.', have: /expo-notifications|firebase\/messaging|onesignal/i, ask: 'Add push notifications with an opt-in prompt.' },
    { id: 'rating', label: 'Ask for a rating', why: 'Store ratings decide whether people install.', have: /expo-store-review|StoreReview|requestReview/i, ask: 'Ask happy users for a store rating after a good moment.' },
    { id: 'offline', label: 'Works without signal', why: 'Many users have patchy connections.', have: /AsyncStorage|expo-sqlite|mmkv|netinfo/i, ask: 'Keep the main data on the phone so it works offline and syncs later.' },
    { id: 'links', label: 'Opens from links', why: 'Share a link that opens the right screen.', have: /expo-linking|linking\.|scheme/i, ask: 'Add deep links so shared links open the right screen.' },
  ],
}

function mobileItems(files: ProjectFiles, all: string): { items: Item[]; passed: Record<AreaId, string[]> } {
  const items: Item[] = []
  const passed = {} as Record<AreaId, string[]>
  const ok = (area: AreaId, text: string) => { (passed[area] ??= []).push(text) }
  const need = (cond: boolean, area: AreaId, good: string, item: Omit<Item, 'area'>) => { if (cond) ok(area, good); else items.push({ ...item, area }) }
  const cfgPath = Object.keys(files).find(p => /(^|\/)(app\.json|app\.config\.(js|ts))$/.test(p))
  const cfg = cfgPath ? fileText(files[cfgPath]) : ''
  need(!!cfg, 'identity', 'The app has a configuration file', { id: 'no-config', severity: 'high', title: 'No app.json', detail: 'There is no app configuration, so a store build has no name or ids.', fix: 'Ask the chat to add the app configuration with a name, slug and version.' })
  need(/"name"\s*:\s*"[^"]{2,}"|name:\s*['"][^'"]{2,}['"]/.test(cfg), 'identity', 'It has a name', { id: 'no-name', severity: 'high', title: 'The app has no name', detail: 'Stores need the name people will see.', fix: 'Set the app name in app.json.' })
  need(/bundleIdentifier|"package"\s*:|package:\s*['"]/.test(cfg), 'identity', 'It has store ids', { id: 'no-ids', severity: 'medium', title: 'No bundle id or package name', detail: 'Each store needs a unique id such as com.yourname.app.', fix: 'Add ios.bundleIdentifier and android.package in app.json.' })
  need(/"version"\s*:|version:\s*['"]/.test(cfg), 'identity', 'It has a version', { id: 'no-version', severity: 'low', title: 'No version number', detail: 'Stores track updates by version.', fix: 'Add a version such as 1.0.0.' })
  need(/"icon"\s*:|icon:\s*['"]/.test(cfg), 'assets', 'It has an icon', { id: 'no-icon', severity: 'high', title: 'No app icon', detail: 'Stores reject an app without an icon.', fix: 'Add a 1024 by 1024 icon and point app.json to it.' })
  need(/splash/i.test(cfg), 'assets', 'It has a launch screen', { id: 'no-splash', severity: 'low', title: 'No launch screen', detail: 'The screen shown while the app opens is the default.', fix: 'Add a splash image and background colour.' })
  need(/privacy/i.test(all) || /privacyPolicy|privacy_policy/i.test(cfg), 'listing', 'A privacy policy is mentioned', { id: 'no-privacy', severity: 'high', title: 'No privacy policy', detail: 'Both stores require a privacy policy address for almost every app.', fix: 'Add a privacy policy page and link to it in the app and in the store listing.' })
  need(/permissions|NSCameraUsageDescription|infoPlist/i.test(cfg) || !/expo-camera|expo-location|expo-contacts|expo-media-library|expo-notifications/.test(all), 'listing', 'Permissions are explained', { id: 'permissions', severity: 'medium', title: 'Permissions are used but not explained', detail: 'The app asks for camera, location, contacts or notifications without saying why in its configuration.', fix: 'Add a plain reason for each permission in app.json.' })
  const persists = /AsyncStorage|expo-sqlite|mmkv|supabase|fetch\(|firebase/i.test(all)
  need(persists, 'data', 'What people enter is kept', { id: 'data-lost', severity: 'high', title: 'What people enter is lost when the app closes', detail: 'Nothing is saved on the phone or sent to a server.', fix: 'Keep the data with AsyncStorage on the phone or a database online.' })
  const fake = /lorem ipsum|you@example\.com|555[- ]?\d{4}|123 main st|todo:/i.exec(all)
  need(!fake, 'quality', 'No made-up text found', { id: 'placeholder', severity: 'medium', title: 'Placeholder text is still in the app', detail: `For example "${fake?.[0]}".`, fix: 'Replace the sample text with your own.' })
  need(!/console\.log\(/.test(all) || (all.match(/console\.log\(/g)?.length ?? 0) < 8, 'quality', 'Little debugging output', { id: 'logs', severity: 'low', title: 'Lots of debugging output', detail: 'Many console.log calls are still in the code.', fix: 'Remove debugging logs before release.' })
  need(/sentry|crashlytics|bugsnag|expo-error|ErrorBoundary|crash-reports/i.test(all), 'crash', 'Crashes are reported', { id: 'no-crash', severity: 'low', title: 'You would not hear about a crash', detail: 'No crash reporting is set up.', fix: 'Add crash reporting so problems reach you.' })
  if (sellsSomething(all, files)) need(/react-native-purchases|revenuecat|expo-in-app-purchases|stripe|razorpay/i.test(all), 'money', 'There is a way to pay', { id: 'no-iap', severity: 'high', title: 'Nothing takes payment', detail: 'The app sells something but no purchase or payment code is present. Stores require their own in-app purchase for digital goods.', fix: 'Add in-app purchases (RevenueCat) or a payment provider for physical goods.' })
  return { items, passed }
}

export function computeReadiness(input: { kind: Kind; name: string; files: ProjectFiles; publishedUrl: string | null }): Readiness {
  const { kind, files } = input
  const ctx: ActionContext = { name: input.name, files, publishedUrl: input.publishedUrl }
  const all = codeText(files)
  const sells = sellsSomething(all, files)
  const collects = collectsSomething(all)
  const items: Item[] = []
  const passed: Partial<Record<AreaId, string[]>> = {}
  const addPassed = (area: AreaId, list: string[]) => { if (list.length) (passed[area] ??= []).push(...list) }

  if (kind === 'mobile') {
    const m = mobileItems(files, all)
    items.push(...m.items)
    for (const [a, p] of Object.entries(m.passed)) addPassed(a as AreaId, p)
    const secrets = secretsSweep(ctx)
    items.push(...secrets.findings.map(f => toItem(f, 'safety')))
    addPassed('safety', secrets.passed)
    const beast = runSecurityBeastScan(files)
    for (const c of beast.checks) {
      if (c.status === 'pass') continue
      if (c.id === 'secrets') continue
      items.push({ id: `beast-${c.id}`, area: 'safety', severity: c.status === 'fail' ? (c.severity === 'critical' ? 'critical' : c.severity === 'high' ? 'high' : 'medium') : 'low', title: c.label, detail: c.detail })
    }
  } else {
    const b = businessReadiness(ctx)
    for (const f of b.findings) items.push(toItem(f, BUSINESS_AREA[f.id] ?? 'found'))
    addPassed('found', b.passed.filter(p => /title|description|published/i.test(p)))
    addPassed('trust', b.passed.filter(p => /privacy|refund|terms/i.test(p)))
    addPassed('contact', b.passed.filter(p => /reach|contact/i.test(p)))
    addPassed('money', b.passed.filter(p => /payment/i.test(p)))
    addPassed('data', b.passed.filter(p => /enter|kept|protected/i.test(p)))
    if (input.publishedUrl) addPassed('live', ['It is published'])

    const pay = paymentsReadiness(ctx)
    if (sells) for (const f of pay.findings) if (f.severity !== 'info' && !items.some(i => i.id === f.id)) items.push(toItem(f, 'money'))
    const data = dataReadiness(ctx)
    if (collects) for (const f of data.findings) if (f.severity !== 'info' && !items.some(i => i.id === f.id)) items.push(toItem(f, 'data'))

    for (const r of [secretsSweep(ctx), authReview(ctx)]) { for (const f of r.findings) if (f.severity !== 'info') items.push(toItem(f, 'safety')); addPassed('safety', r.passed) }
    const beast = runSecurityBeastScan(files)
    for (const c of beast.checks) {
      if (c.status === 'pass' || c.id === 'secrets') continue
      items.push({ id: `beast-${c.id}`, area: 'safety', severity: c.status === 'fail' ? (c.severity === 'critical' ? 'critical' : c.severity === 'high' ? 'high' : 'medium') : 'low', title: c.label, detail: c.detail })
    }
    for (const r of [accessibilityCheck(ctx), linksAndForms(ctx)]) { for (const f of r.findings) if (f.severity !== 'info') items.push(toItem(f, 'quality')); addPassed('quality', r.passed) }
    if (kind !== 'website') { const e = envDoctor(ctx); for (const f of e.findings) if (f.severity !== 'info') items.push(toItem(f, 'setup')); addPassed('setup', e.passed) }
    const hasAnalytics = NEXT[kind].find(n => n.id === 'analytics')?.have.test(all)
    if (kind === 'website') {
      if (!hasAnalytics) items.push({ id: 'no-analytics', area: 'growth', severity: 'medium', title: 'You cannot see who visits', detail: 'No visitor analytics is installed.', fix: 'Add visitor analytics.' })
      else addPassed('growth', ['Visitors are counted'])
      if (!/<form[\s>]|wa\.me|api\.whatsapp\.com|mailto:|tel:/i.test(all)) items.push({ id: 'no-leads', area: 'growth', severity: 'medium', title: 'No way to catch an enquiry', detail: 'There is no form or WhatsApp button.', fix: 'Add an enquiry form or a WhatsApp button.' })
      else addPassed('growth', ['A visitor can get in touch with one tap'])
      if (!/og:image|og:title/i.test(all)) items.push({ id: 'no-share', area: 'growth', severity: 'low', title: 'The link looks plain when shared', detail: 'No share preview (title, description, picture).', fix: 'Add share preview tags.' })
    }
  }

  const weights = { ...WEIGHTS[kind] }
  if (!sells) delete weights.money
  if (!collects && kind !== 'website') delete weights.data
  const areas: Area[] = (Object.keys(weights) as AreaId[]).map(id => {
    const mine = items.filter(i => i.area === id)
    const pass = passed[id] ?? []
    // A part with no findings and nothing noted as checked is an unknown, not a pass; it still scores 100 so the person is not punished for what nothing could judge.
    return { id, label: AREA_LABEL[id], weight: weights[id]!, score: scoreOf(mine), items: mine, passed: [...new Set(pass)] }
  })
  const total = areas.reduce((n, a) => n + a.weight, 0)
  const percent = cap(areas.reduce((n, a) => n + a.score * a.weight, 0) / (total || 1))
  const weightOf = (i: Item) => SEVERITY_WEIGHT[i.severity] * (weights[i.area] ?? 1)
  const missing = items.filter(i => weights[i.area] != null).sort((a, b) => weightOf(b) - weightOf(a)).slice(0, 12)
  // A serious problem stops "ready" whatever the number says; three of them mean it is not close.
  const counted = items.filter(i => weights[i.area] != null)
  const critical = counted.filter(i => i.severity === 'critical').length
  const high = counted.filter(i => i.severity === 'high').length
  const verdict: Readiness['verdict'] = percent >= 80 && critical === 0 && high === 0 ? 'ready' : percent >= 55 && critical === 0 && high <= 2 ? 'almost' : 'not-ready'
  const headline = verdict === 'ready' ? 'Ready to take to market.' : verdict === 'almost' ? 'Almost ready. A few things stand in the way.' : 'Not ready yet. Start with the first items below.'
  const next = NEXT[kind].filter(n => !n.have.test(all)).map(({ id, label, why, ask }) => ({ id, label, why, ask }))
  const notChecked = kind === 'mobile'
    ? ['A real build on a real phone', 'Store review rules for your category', 'Screenshots and the store description', 'Whether a purchase actually completes']
    : ['Whether a real payment goes through', 'How it behaves with many visitors at once', 'The live server and database settings', 'Your legal duties where you trade']
  return { kind, percent, verdict, headline, areas, missing, next, notChecked }
}

/** The kind of project, from how it was created. */
export function kindOf(projectType: string | null | undefined, isPhone: boolean): Kind {
  if (isPhone || projectType === 'mobile') return 'mobile'
  if (projectType === 'website') return 'website'
  if (projectType === 'saas') return 'saas'
  return 'app'
}
