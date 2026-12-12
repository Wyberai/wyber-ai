// The test bench result as something an owner can act on: one number, and for each step that did not pass, the one thing to do next.
// Pure. The fix is a plain description; the editor decides how to carry it out (open a screen, ask the builder, press Publish).
import type { BenchReport, Step } from './bench'

/** A critical step counts three times: if it fails nothing else matters. */
const WEIGHT = (s: Step) => (s.critical ? 3 : 1)
const EARNED: Record<Step['status'], number> = { pass: 1, warn: 0.5, fail: 0, skip: 0 }

/** 0 to 100. Skipped steps are left out. A site an assistant cannot use at all never scores above 49, and one with things to fix never above 89. */
export function scoreOf(report: Pick<BenchReport, 'steps' | 'verdict'>): number {
  const counted = report.steps.filter(s => s.status !== 'skip')
  const total = counted.reduce((n, s) => n + WEIGHT(s), 0)
  if (!total) return 0
  const raw = Math.round((100 * counted.reduce((n, s) => n + WEIGHT(s) * EARNED[s.status], 0)) / total)
  return report.verdict === 'not-ready' ? Math.min(raw, 49) : report.verdict === 'needs-work' ? Math.min(raw, 89) : raw
}

export type Fix =
  | { kind: 'chat'; label: string; prompt: string }
  /** Where requests go is set up from the plugin tray beside the chat box, so the editor opens the chat and says where to look. */
  | { kind: 'setup-destination'; label: string; hint: string }
  | { kind: 'publish'; label: string; hint: string }
  | { kind: 'none'; hint: string }

const DESTINATION: Fix = { kind: 'setup-destination', label: 'Choose where requests go', hint: 'Under the message box, press Business plugins, pick where requests should go (for example Gmail or Google Sheets) and sign in. Then press Publish and run the test again.' }
const PUBLISH_AGAIN = (hint: string): Fix => ({ kind: 'publish', label: 'Publish again', hint })

const FORM_PROMPT = 'Add a simple contact form to this site so visitors, and the assistants that act for them, can send the business a message. Use fields for name, email, phone and message (name and email required). Match the existing design. Do not change anything else.'
const SECRETS_PROMPT = 'Remove any form field that asks for a password, card number, bank details, identity number or one-time code. Ask for those only through a proper payment or sign-in step, never in a contact or booking form. Do not change anything else.'

/** What to do about a step that did not pass. Never promises more than it can do: some things only the owner can supply. */
export function fixFor(step: Step): Fix | null {
  if (step.status === 'pass' || step.status === 'skip') return null
  if (/not_connected|has not chosen where requests go/i.test(step.detail) || step.id === 'owner-reachable') return DESTINATION
  switch (step.id) {
    case 'actions-found': return PUBLISH_AGAIN('This site was published before assistants could use it. Press Publish to update it.')
    case 'actions-listed': return { kind: 'chat', label: 'Add a contact form', prompt: FORM_PROMPT }
    case 'secrets-never-asked': return { kind: 'chat', label: 'Remove those fields', prompt: SECRETS_PROMPT }
    case 'facts-found': {
      const missing = /Not found on the page: ([^.]+)\./.exec(step.detail)?.[1]
      const prompt = missing
        ? `Write these business details out as plain text on the page, in the footer and on the Contact section, so people and assistants can find them: ${missing}. Use only the details I give you. If you do not have one of them, ask me for it. Never invent a phone number, address, hours or price. Do not change anything else.`
        : 'Check that the business name, phone, email, address, opening hours and prices are written as plain text on the page, and fix any that disagree with each other. Never invent details: ask me if one is missing. Do not change anything else.'
      return { kind: 'chat', label: 'Ask the builder to add them', prompt }
    }
    case 'page-readable': return { kind: 'none', hint: 'Something is turning assistant browsers away. If you use a firewall or a bot-blocking setting on your own domain, allow assistants through it.' }
    case 'structured-data': case 'llms-txt': case 'cors-open': return PUBLISH_AGAIN('Press Publish to update it.')
    default: return PUBLISH_AGAIN('Press Publish to update the site, then run the test again.')
  }
}

/** One line for the top of the panel. */
export function headline(report: Pick<BenchReport, 'verdict' | 'summary'>): string {
  switch (report.verdict) {
    case 'ready': return 'An assistant can find your site, read it and send you a request.'
    case 'needs-work': return `It works. ${report.summary.failed + report.summary.warnings} thing${report.summary.failed + report.summary.warnings === 1 ? '' : 's'} to improve.`
    default: return 'An assistant cannot use your site yet. Fix the items in red first.'
  }
}
