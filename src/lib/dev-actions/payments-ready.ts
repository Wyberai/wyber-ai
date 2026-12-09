// "Payments readiness": says in plain words whether an app that looks like it sells things really takes money. The commonest way a generated store
// lets its owner down is a Pay button that shows "Thank you" and charges nobody, so that is the first thing this looks for. Reads the files only.
import { readConfig, CONFIG_PATH } from '../app-functions/config'
import { CLIENT_PATH, isDetached } from '../app-functions/client-file'
import { codeFiles } from './static-checks'
import { finish, fileText, type ActionContext, type ActionResult, type Finding } from './types'

export type PayMode = 'nothing-to-pay' | 'platform-gateway' | 'own-provider-code' | 'not-real'

export const PAY_MODE_TEXT: Record<PayMode, string> = {
  'nothing-to-pay': 'nothing in this app asks anyone to pay',
  'platform-gateway': 'payments go through the WyberAi payment gateway, with prices set on the server',
  'own-provider-code': 'the app talks to a payment provider from its own code',
  'not-real': 'the app looks like it sells things, but no payment is really taken',
}

const SELLS = /\b(add to cart|checkout|buy now|place order|order now|pay now|subscribe|add to bag|purchase)\b/i
const PRICE = /(?:₹|\$|€|£|\bRs\.?\s?|\bINR\s?|\bUSD\s?)\s?\d[\d,]*(?:\.\d{1,2})?/
const GATEWAY_USE = /\bbuy\s*\(\s*['"`]([a-z0-9][a-z0-9_-]*)['"`]/g
const GATEWAY_IMPORT = /from\s+['"][^'"]*app-functions['"]/
const OWN_PROVIDER = /\b(loadStripe|redirectToCheckout|new\s+Razorpay|Razorpay\(|paypal\.Buttons|checkout\.dodopayments|paddle\.|lemonsqueezy)/i
const CARD_FIELDS = /(card\s?number|cardnumber|\bcvv\b|\bcvc\b|card-number|cc-number|expiry\s?date|autocomplete=["']cc-)/i
// A handler that says the payment worked without asking anyone: success text or state set inside a timer or straight in a click handler.
const FAKE_SUCCESS = /(setTimeout\([\s\S]{0,160}?(?:setPaid|setOrderPlaced|setSuccess|setPaymentSuccess|setOrderConfirmed|setCompleted|setCheckoutDone)|(?:onClick|onSubmit)=\{\s*\(\)\s*=>\s*(?:setPaid|setOrderPlaced|setPaymentSuccess|setOrderConfirmed|setCheckoutDone)\()/

export function paymentsReadiness(ctx: ActionContext): ActionResult {
  const code = codeFiles(ctx.files, /\.(tsx?|jsx?)$/).filter(([p]) => p !== CLIENT_PATH)
  const all = code.map(([, t]) => t).join('\n')
  const sells = SELLS.test(all) && PRICE.test(all)
  const uses = [...all.matchAll(GATEWAY_USE)].map(m => m[1])
  const importsGateway = code.some(([, t]) => GATEWAY_IMPORT.test(t))
  const own = OWN_PROVIDER.test(all)
  const mode: PayMode = importsGateway && uses.length ? 'platform-gateway' : own ? 'own-provider-code' : sells ? 'not-real' : 'nothing-to-pay'

  const findings: Finding[] = []
  const passed: string[] = []
  const cfg = readConfig(ctx.files as Record<string, { content?: string } | string>)
  const client = fileText(ctx.files[CLIENT_PATH])

  for (const [path, text] of code) {
    if (CARD_FIELDS.test(text) && /<input|TextInput|<Input/.test(text)) findings.push({ id: 'collects-card-details', severity: 'critical', title: 'The app asks people to type their card number', where: path, detail: 'Card details must never pass through your own app: it breaks the payment companies\' rules and a leak is your responsibility. Anything typed here would also go nowhere, because the app has no way to charge it.', fix: 'Remove the card fields and send people to the payment provider\'s own page with the Buy button from the Payments tab.' })
    if (FAKE_SUCCESS.test(text)) findings.push({ id: 'fake-payment-success', severity: 'high', title: 'A Pay button shows success without any payment', where: path, detail: 'The page marks the order as paid straight from a click or a timer. Nobody is charged, so a visitor gets what they asked for for free.', fix: 'Replace it with the Buy button from the Payments tab, and only show "paid" once the order status says paid.' })
  }

  if (mode === 'not-real') findings.push({ id: 'no-real-payment', severity: 'high', title: 'This looks like a shop, but no payment is taken', detail: 'The app has prices and Buy or Checkout buttons, but nothing in it can actually collect money.', fix: 'Open the Payments tab, add your items and your payment keys, then ask the AI to add the Buy buttons.' })
  if (mode === 'platform-gateway') {
    if (!cfg.ok) findings.push({ id: 'gateway-not-connected', severity: 'high', title: 'The app calls buy(), but payments are not connected', detail: cfg.error, fix: 'Open the Payments tab and press Connect payments.' })
    else {
      const unknown = [...new Set(uses.filter(k => !(k in cfg.checkout.items)))]
      if (unknown.length) findings.push({ id: 'buy-unknown-item', severity: 'high', title: `buy() is called for item${unknown.length > 1 ? 's' : ''} that ${unknown.length > 1 ? 'are' : 'is'} not in your price list`, where: unknown.join(', '), detail: 'The server refuses an item it does not know, so these buttons will always fail.', fix: 'Use one of: ' + Object.keys(cfg.checkout.items).join(', ') + ', or add the item in the Payments tab.' })
      else passed.push(`Every Buy button points at an item in your price list (${[...new Set(uses)].join(', ')})`)
      const unused = Object.keys(cfg.checkout.items).filter(k => !uses.includes(k))
      if (unused.length) findings.push({ id: 'item-without-button', severity: 'low', title: `No Buy button for ${unused.join(', ')}`, detail: 'These items are in your price list but nothing in the app sells them.', fix: 'Ask the AI to add a Buy button for them, or remove them from the list.' })
    }
    if (isDetached(client)) findings.push({ id: 'payments-detached', severity: 'high', title: 'This copy of the project is not connected to payments yet', where: CLIENT_PATH, detail: 'A copied project does not inherit its original\'s payment connection, so every Buy button will say payments are not connected.', fix: 'Open the Payments tab and press Connect payments for this project.' })
    else if (!client) findings.push({ id: 'client-missing', severity: 'high', title: 'The payment file is missing', where: CLIENT_PATH, detail: 'The app imports it, but it is not in the project.', fix: 'Press Connect payments again in the Payments tab to write it.' })
    const ignoresResult = code.some(([, t]) => /\bbuy\s*\(/.test(t) && !/\.ok\b|orderStatus|paid/.test(t))
    if (ignoresResult) findings.push({ id: 'buy-result-ignored', severity: 'medium', title: 'The app does not look at whether the payment worked', detail: 'A failed or cancelled payment would look the same as a successful one.', fix: 'Show the error from buy() and only confirm the order when the result says it was paid.' })
    if (cfg.ok && !findings.length) passed.push('Payments are connected and the Buy buttons use them')
  }
  if (mode === 'own-provider-code') findings.push({ id: 'own-provider-code', severity: 'info', title: 'The app calls a payment provider from its own code', detail: 'That can work if the payment is created on a server you run and checked there. A published WyberAi page has no server of its own, so the amount can usually be changed by the visitor.', fix: 'Use the Payments tab, which sets prices on the server and checks every payment.' })
  if (mode === 'nothing-to-pay') passed.push('Nothing in this app asks anyone to pay, so there is nothing to check')

  const summary = `${mode === 'nothing-to-pay' ? 'Nothing in this app asks anyone to pay.' : `In this app, ${PAY_MODE_TEXT[mode]}.`}${findings.filter(f => f.severity !== 'info').length ? ` ${findings.filter(f => f.severity !== 'info').length} thing${findings.filter(f => f.severity !== 'info').length === 1 ? '' : 's'} to fix.` : ''}`
  const extra = ['## How payments work in this app', '', `- ${PAY_MODE_TEXT[mode][0].toUpperCase()}${PAY_MODE_TEXT[mode].slice(1)}`, `- Price list on the server: ${cfg.ok ? Object.keys(cfg.checkout.items).length + ' item(s), ' + cfg.checkout.provider : 'not set up'}`, `- Files: ${CONFIG_PATH} ${cfg.ok ? 'found' : 'not found'}, ${CLIENT_PATH} ${client ? 'found' : 'not found'}`].join('\n')
  return finish('payments-ready', 'Payments readiness', summary, findings, passed, ['Whether your payment keys are saved and still valid: that is checked when you connect', 'Whether the provider\'s webhook is set up and delivering', 'A real test payment: make one with your provider\'s test card on the published app', 'Refund, tax and invoice rules for your country'], { extra })
}
