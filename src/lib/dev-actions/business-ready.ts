// "Is it ready for customers?": one plain answer across the whole path a customer takes (find it, trust it, order or ask, pay, be remembered),
// built from the data and payments checks plus the things every business page needs. It reads the project only.
import { codeFiles } from './static-checks'
import { dataReadiness } from './data-ready'
import { paymentsReadiness } from './payments-ready'
import { fileText, finish, type ActionContext, type ActionResult, type Finding } from './types'

export type Stage = 'found' | 'trusted' | 'contact' | 'pay' | 'records'
export const STAGE_LABEL: Record<Stage, string> = {
  found: 'People can find it',
  trusted: 'People can trust it',
  contact: 'People can reach you',
  pay: 'People can pay',
  records: 'You keep what they enter',
}

const SELLS = /\b(add to cart|buy now|checkout|order now|add to basket|place order)\b|\bprice\s*:\s*['"`]?[₹$€£]?\s?\d/i

export function businessReadiness(ctx: ActionContext): ActionResult {
  const code = codeFiles(ctx.files, /\.(tsx?|jsx?|html|vue|svelte)$/)
  const all = code.map(([, t]) => t).join('\n')
  const html = fileText(ctx.files?.['index.html'])
  const sells = SELLS.test(all) || !!fileText(ctx.files?.['app-functions.json'])

  const findings: Finding[] = []
  const passed: string[] = []
  const blocked = new Set<Stage>()
  const check = (stage: Stage, ok: boolean, good: string, finding: Finding) => {
    if (ok) { passed.push(good); return }
    findings.push(finding)
    if (finding.severity === 'critical' || finding.severity === 'high') blocked.add(stage)
  }

  check('found', !!ctx.publishedUrl, 'The app is published', { id: 'not-published', severity: 'high', title: 'Nobody can open it yet', detail: 'The app has not been published, so there is no address to give a customer.', fix: 'Press Publish, then share the address.' })
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() ?? ''
  check('found', title.length >= 10 && !/^(vite|react|app|untitled|my app)\b/i.test(title), 'The page has a real title', { id: 'weak-title', severity: 'low', title: 'The page title does not say what you do', detail: title ? `Search results and shared links would show "${title.slice(0, 60)}".` : 'There is no page title.', fix: 'Ask the AI for a title that names the business and the town or trade.' })
  check('found', /<meta[^>]+name=["']description["']/i.test(html) || /name:\s*['"]description['"]/.test(all), 'The page has a description for search results', { id: 'no-description', severity: 'low', title: 'No description for search and shared links', detail: 'Without one, the preview under your link is guessed.', fix: 'Ask the AI to add a meta description.' })

  check('trusted', /privacy/i.test(all), 'There is a privacy notice', { id: 'no-privacy', severity: sells ? 'high' : 'medium', title: 'No privacy notice', detail: 'Anything that collects a name, phone or email should say what happens to it.', fix: 'Ask the AI to add a Privacy page in plain words, and check it says what you really do.' })
  if (sells) {
    check('trusted', /refund|return policy|returns|cancellation/i.test(all), 'There are refund or cancellation terms', { id: 'no-refund-terms', severity: 'high', title: 'No refund or cancellation terms', detail: 'Payment providers usually ask for them before approving an account, and buyers look for them.', fix: 'Ask the AI to add a Refunds and cancellations page. Write your real terms.' })
    check('trusted', /terms (of|and)|terms &amp;|terms &/i.test(all), 'There are terms of sale', { id: 'no-terms', severity: 'medium', title: 'No terms page', detail: 'It sets out what the buyer gets and what happens if something goes wrong.', fix: 'Ask the AI to add a Terms page and read it carefully.' })
  }

  const reach = /mailto:|tel:|wa\.me|api\.whatsapp\.com|type=["']email["']|<form[\s>]/i.test(all)
  check('contact', reach, 'A customer has a way to reach you', { id: 'no-contact', severity: 'high', title: 'No way to reach you', detail: 'There is no email link, phone link, WhatsApp link or form.', fix: 'Add a contact section with your real phone number or email, or a form.' })
  const fake = all.match(/\b(555[- ]?\d{4}|123[- ]?456[- ]?7890|you@example\.com|info@example\.com|hello@example\.com|john\.doe|lorem ipsum|123 main st)/i)
  check('contact', !fake, 'No made-up contact details found', { id: 'placeholder-contact', severity: 'high', title: 'Made-up contact details are still on the page', detail: `For example "${fake?.[0] ?? ''}". A customer who uses it reaches nobody.`, fix: 'Replace every sample phone number, email and address with your real ones.' })

  const pay = paymentsReadiness(ctx)
  if (sells) {
    const blocking = pay.findings.filter(f => f.severity === 'critical' || f.severity === 'high')
    check('pay', blocking.length === 0 && !!fileText(ctx.files?.['app-functions.json']), 'Payments are connected', { id: 'cannot-pay', severity: 'high', title: 'A customer cannot pay you yet', detail: blocking[0]?.title ?? 'Things are for sale but no payment provider is connected.', fix: 'Open the Payments tab and connect your provider, then run Payments readiness.' })
  }

  const data = dataReadiness(ctx)
  const collects = /<form[\s>]|<input[\s>]|<textarea[\s>]/i.test(all)
  const lost = data.findings.some(f => f.id === 'data-in-memory' || f.id === 'data-browser-only')
  if (collects) check('records', !lost, 'What people enter is kept', { id: 'records-lost', severity: 'high', title: 'What people enter does not reach you', detail: 'It stays in their own browser or disappears on reload, so you never see it.', fix: 'Press Login & data at the top to connect a database, or ask the AI to send form entries to you.' })
  const exposed = data.findings.filter(f => f.id === 'rls-off' || f.id === 'policy-open' || f.id === 'fake-login')
  if (exposed.length) { findings.push({ id: 'records-open', severity: 'critical', title: "Customers' records are not protected", detail: exposed[0].title, fix: 'Run Data readiness and fix what it marks critical or high before real people use it.' }); blocked.add('records') }

  const stages = (Object.keys(STAGE_LABEL) as Stage[]).filter(s => s !== 'pay' || sells)
  const summary = blocked.size
    ? `Not ready for customers yet. Blocked: ${[...blocked].map(s => STAGE_LABEL[s].toLowerCase()).join('; ')}.`
    : findings.length ? 'A customer could use it today. A few things would make it better.' : 'Nothing in the files stops a customer using it today.'
  const extra = ['## The path a customer takes', '', ...stages.map(s => `- ${blocked.has(s) ? 'Blocked' : 'Open'}: ${STAGE_LABEL[s]}`)].join('\n')
  return finish('business-ready', 'Ready for customers?', summary, findings, passed, [
    'Whether the pages really work when clicked: use "Run it in a real browser"',
    'Whether a payment goes through: make one test payment',
    'Your legal duties where you trade (tax, licences, data protection): ask someone qualified',
  ], { extra })
}
