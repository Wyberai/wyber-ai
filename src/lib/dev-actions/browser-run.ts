// "Run it in a real browser": opens the published page's own file in a headless browser at phone and desktop width, and reports what a visitor would hit:
// script errors, an empty screen, a page wider than the phone, and buttons that crash it. It never presses anything that sounds like it spends,
// deletes or sends, and the page cannot reach private addresses or WyberAi's own interfaces while it runs.
import { finish, type ActionContext, type ActionResult, type Finding } from './types'

export interface ViewReport { width: number; textLength: number; scrollWidth: number; errors: string[]; clicked: number; broke: { label: string; problem: string }[] }
export type Browse = (html: string, width: number) => Promise<ViewReport>

export const WIDTHS = [390, 1280] as const
export const MAX_CLICKS = 8
/** Buttons never pressed by the check. */
export const RISKY = /\b(delete|remove|clear|reset|erase|pay|buy|checkout|order|purchase|subscribe|send|submit|sign ?out|log ?out|unpublish|cancel)\b/i

/** Requests the page may make while being checked: public https only, never WyberAi's own interfaces. */
export function mayRequest(url: string): boolean {
  if (/^(data|blob|about):/i.test(url)) return true
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (u.protocol !== 'https:') return false
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.includes(':') || /^\d+(\.\d+){3}$/.test(h) || !h.includes('.')) return false
  if (/(^|\.)wyberai\.com$/.test(h) && u.pathname.startsWith('/api/')) return false
  return true
}

const short = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 140)

export async function browserRun(ctx: ActionContext, browse: Browse | undefined): Promise<ActionResult> {
  const html = ctx.publishedHtml
  if (!html) throw new Error('Publish the project first, so there is a built page to run.')
  if (!browse) throw new Error('The test browser is not available right now.')
  const views: ViewReport[] = []
  for (const w of WIDTHS) views.push(await browse(html, w))

  const findings: Finding[] = []
  const passed: string[] = []
  const errors = [...new Set(views.flatMap(v => v.errors.map(short)))]
  if (errors.length) findings.push({ id: 'script-errors', severity: 'high', title: `The page reports ${errors.length} error${errors.length === 1 ? '' : 's'} while loading or being clicked`, detail: errors.slice(0, 3).join(' | '), fix: 'Paste these into the chat and ask the AI to fix them.' })
  else passed.push('No script errors while loading and clicking')

  const blank = views.filter(v => v.textLength < 20)
  if (blank.length) findings.push({ id: 'blank-page', severity: 'critical', title: 'A visitor sees an empty page', detail: `Almost no text appeared at ${blank.map(v => v.width + 'px').join(' and ')}.`, fix: 'Open the published address yourself, then ask the AI why nothing renders.' })
  else passed.push('The page shows content on phone and desktop')

  const phone = views.find(v => v.width === WIDTHS[0])
  if (phone && phone.scrollWidth > phone.width + 8) findings.push({ id: 'wider-than-phone', severity: 'medium', title: 'The page is wider than a phone screen', detail: `It is ${phone.scrollWidth}px wide on a ${phone.width}px screen, so people have to scroll sideways.`, fix: 'Ask the AI to make the widest section fit a small screen.' })
  else if (phone) passed.push('Nothing sticks out sideways on a phone')

  const broke = views.flatMap(v => v.broke.map(b => ({ ...b, width: v.width })))
  if (broke.length) findings.push({ id: 'button-breaks', severity: 'high', title: `Pressing "${short(broke[0].label)}" breaks the page`, detail: `${short(broke[0].problem)}${broke.length > 1 ? ` (${broke.length - 1} more)` : ''}`, fix: 'Ask the AI to fix what happens when that button is pressed.' })
  else if (views.some(v => v.clicked)) passed.push(`Pressed ${views.reduce((n, v) => n + v.clicked, 0)} buttons and links without breaking the page`)

  const summary = findings.length ? `${findings.length} problem${findings.length === 1 ? '' : 's'} a visitor would meet.` : 'It loaded and held up in a real browser, on phone and desktop.'
  return finish('browser-run', 'Run it in a real browser', summary, findings, passed, [
    'Sign-in, payments and anything that sends or deletes: those buttons are never pressed',
    'Whether records survive a reload for a signed-in person',
    'Other browsers and real phones',
  ])
}
