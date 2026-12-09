// The instruction sent to the builder after payments are connected: add Buy buttons that call the generated client file. The builder does the
// screens; it is told not to touch the price list or the client file, and never to write a key or server code.
import type { PayItem } from './config'

export const money = (amount: number, currency: string): string => `${(amount / 100).toFixed(2)} ${currency}`

export function buyButtonsPrompt(items: Record<string, PayItem>, currency: string): string {
  const list = Object.entries(items).map(([key, it]) => `- "${key}": ${it.name}, ${money(it.amount, currency)}${it.billing ? ` every ${it.billing} (subscription)` : ''}`).join('\n')
  const recurring = Object.values(items).some(i => i.billing)
  const memberRules = !recurring ? [] : [
    '- Subscription items: the button says "Subscribe" and calls `buy("<item key>", { email })` with the email of the signed-in person. They must be signed in first with the database sign-in of the app; add sign-in if the app has none.',
    '- To decide what a person may see, call `mySubscription(accessToken)` from the payment file with the token from `supabase.auth.getSession()`. Show paid screens only when `active` is true, and show "Subscribe" otherwise. Never keep "is subscribed" in localStorage.',
    '- Add an account section showing each plan, the date it is paid up to, and a "Cancel subscription" button that calls `cancelSubscription(accessToken, "<item key>")` after asking the person to confirm.',
  ]
  return [
    'Add real payment buttons to this app, using the payment file that is already in the project (src/lib/app-functions.ts). Do not edit that file or app-functions.json, do not write any server code, and never put a key or a secret in the code.',
    '',
    'Items for sale (use these exact item keys):',
    list,
    '',
    'Rules:',
    '- Wherever the app offers one of these items, add a clear Buy button. On click: `const r = await buy("<item key>", { quantity })` imported from the payment file. While it runs, disable the button and show "Opening payment…".',
    '- If `r.ok` is false, show `r.error` in plain words next to the button. If it is true for Razorpay, show "Payment received. Thank you." and keep the order id in the page.',
    '- For Stripe and Dodo Payments, the buyer returns to this page with `?paid=<order id>` in the address. On load, if that is present, call `orderStatus(id)` and show a confirmation when the status is "paid", or "Waiting for confirmation" when it is not yet.',
    '- Show the price on the page from the list above for display only. The real price is set on the server and cannot be changed from the page.',
    ...memberRules,
    '- Keep the existing design. Do not remove any other feature.',
  ].join('\n')
}
