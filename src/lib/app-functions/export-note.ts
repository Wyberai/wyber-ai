// What a person gets when they take an app that takes payments out of WyberAi. The app's Buy buttons call a WyberAi address with the project's id; the
// provider keys are in the owner's WyberAi vault, never in the files. So the download works only while the gateway is reachable, and moving away means
// putting the same few lines on the person's own server. Saying so in the download is part of not locking anyone in.
import { readConfig, CONFIG_PATH } from './config'
import { CLIENT_PATH, isDetached } from './client-file'

type FileVal = { content?: string } | string | undefined
const text = (v: FileVal) => (typeof v === 'string' ? v : v?.content ?? '')

export function paymentsExportNote(files: Record<string, FileVal>): string | null {
  const client = text(files[CLIENT_PATH])
  if (!client || isDetached(client)) return null
  const cfg = readConfig(files as Record<string, { content?: string } | string>)
  const provider = cfg.ok ? { razorpay: 'Razorpay', stripe: 'Stripe', dodo: 'Dodo Payments' }[cfg.checkout.provider] : 'your payment provider'
  const items = cfg.ok ? Object.entries(cfg.checkout.items).map(([k, i]) => `- \`${k}\`: ${i.name}, ${(i.amount / 100).toFixed(2)} ${cfg.checkout.currency}`).join('\n') : '(see app-functions.json)'
  return `# Payments after you leave WyberAi

This app takes payments through ${provider}, using WyberAi's payment gateway.

## What that means today

- The Buy buttons call \`${CLIENT_PATH}\`, which calls a WyberAi address with this project's id.
- Your ${provider} keys are **not** in these files. They are saved in your WyberAi account, and the gateway uses them for you.
- The prices are set on the server side, from \`${CONFIG_PATH}\`:

${items}

So this download will keep taking payments **while the gateway is reachable and your WyberAi account has the keys**, and not otherwise.

## To run payments on your own server

1. Make one server endpoint (any host that can run code) that, given an item key and a quantity, looks the price up in \`${CONFIG_PATH}\` (never from the browser), creates the payment with ${provider}'s API using your own secret key from an environment variable, and returns what the browser needs to open the payment page.
2. Receive ${provider}'s webhook on your server, check its signature with your webhook secret, check the amount matches the order, and only then mark an order paid.
3. Change \`GATEWAY\` at the top of \`${CLIENT_PATH}\` to your endpoint, or replace the file.

Never put a secret key or a price the buyer can change into the browser code. Test with ${provider}'s test mode before you take real money.
`
}
