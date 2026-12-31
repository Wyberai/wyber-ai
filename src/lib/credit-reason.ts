// How a credit history line reads to the person. The stored reason is an internal string, for example
// "refund:Empty Generation|Full|Smaller Edit|P=8e375cd6" (a refund, why, which pass, which project), which showed up as it was.

import { ACTIONS } from '@/lib/dev-actions/registry'

// Reasons whose stored form does not read as words.
const NAMED: Record<string, string> = {
  'free-pass': 'Free check of your build',
  'free-pass-plan': 'Free planning',
  'free-pass-selfheal': 'Free error fix',
  'free-pass-ask': 'Question (Ask only)',
  'app-ai': 'AI answers inside your app',
  'build-image-gen': 'Pictures for your build',
}

/** The figure beside a line. A stored amount is what was taken, so a refund is negative. */
export function creditChange(amount: number): { text: string; tone: 'spent' | 'back' | 'free' } {
  if (!amount) return { text: 'Free', tone: 'free' }
  return amount < 0 ? { text: `+${-amount} cr`, tone: 'back' } : { text: `−${amount} cr`, tone: 'spent' }
}

/** The words to show for a stored credit reason. Never returns an internal id or a pipe. */
export function friendlyCreditReason(reason: string | null | undefined): string {
  const raw = String(reason ?? '').trim()
  if (!raw) return 'Credit change'
  // Only the first part says why; the rest are internal pass names and a project id.
  const firstPart = (s: string) => s.split('|')[0].trim()
  const words = (s: string) => firstPart(s).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
  // A check run from the Actions panel is named as it is on its button.
  const action = raw.match(/^dev-action:(.+)$/i)
  if (action) return ACTIONS.find(a => a.id === action[1])?.label ?? sentence(words(action[1]))
  // The holiday offer's zero-credit lines carry the project id after the colon.
  if (/^holiday-free:/i.test(raw)) return 'Free first project (holiday offer)'
  if (raw === 'holiday-free-plan') return 'Free plan (holiday offer)'
  // Purchases carry the store's event id after the colon.
  if (/^topup:/i.test(raw)) return 'Credit top-up'
  if (/^sub:/i.test(raw)) return 'Plan credits'
  if (Object.prototype.hasOwnProperty.call(NAMED, firstPart(raw))) return NAMED[firstPart(raw)]
  const refund = raw.match(/^refund\s*:\s*(.*)$/i)
  if (refund) {
    const why = words(refund[1])
    return why ? `Refund: ${why}` : 'Refund'
  }
  return sentence(words(raw)) || 'Credit change'
}
