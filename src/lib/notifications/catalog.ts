// What each thing that rings the bell says, in one place: the bell, the phone push and the settings list all read it, so they cannot
// drift apart. A notice never holds anything about a customer: no name, no email, no card detail. It says what happened and where to look.

import { fmt } from '@/lib/financials/format'

export type Tone = 'good' | 'warn' | 'bad' | 'info'
export type Icon = 'money' | 'bug' | 'chat' | 'rocket' | 'build' | 'bolt' | 'mail' | 'bell' | 'gift' | 'chart'
export interface Notice { title: string; body: string; tone: Tone; icon: Icon; /** A path on this site, or an https address; null when there is nowhere to go. */ href: string | null }

type Payload = Record<string, unknown> | null | undefined
const str = (p: Payload, k: string, max = 160): string => { const v = p?.[k]; return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '' }
const num = (p: Payload, k: string): number | null => { const v = p?.[k]; return typeof v === 'number' && Number.isFinite(v) ? v : null }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Where a notice about a project leads: the project, with the panel that matters opened. */
const project = (p: Payload, open?: string): string | null => { const id = str(p, 'projectId', 40); return UUID.test(id) ? `/project/${id}${open ? `?open=${open}` : ''}` : null }
const safeHref = (v: string): string | null => (v.startsWith('/') && !v.startsWith('//') ? v : /^https:\/\//i.test(v) ? v : null)
const on = (p: Payload) => str(p, 'projectName', 60) || 'your app'

export const CATEGORIES: { id: string; label: string; hint: string; types: string[] }[] = [
  { id: 'money', label: 'Money', hint: 'A payment arrives or needs checking, a subscription is cancelled or behind', types: ['payment_received', 'payment_check', 'subscription_cancelled', 'subscription_past_due'] },
  { id: 'problems', label: 'Problems', hint: 'Visitors hit an error in your app', types: ['app_error'] },
  { id: 'customers', label: 'Customers', hint: 'A visitor sends a form, or someone leaves feedback', types: ['new_enquiry', 'preview_comment'] },
  { id: 'product', label: 'Your projects', hint: 'A build finishes or a project goes live', types: ['build_complete', 'published'] },
  { id: 'account', label: 'Your account', hint: 'Credits run low, a referral pays, your weekly summary, scheduled agents', types: ['credits_low', 'referral', 'weekly_digest', 'scheduled_agent_skipped', 'scheduled_agent_ran'] },
]
export const KNOWN_TYPES = new Set(CATEGORIES.flatMap(c => c.types))

/** The notice for an event, or null when the type is not one we know (the bell then shows a plain line and push keeps its own wording). */
export function describeNotice(type: string, payload?: Payload): Notice | null {
  switch (type) {
    case 'payment_received': {
      const amount = num(payload, 'amount'), cur = str(payload, 'currency', 3).toUpperCase()
      const item = str(payload, 'item', 60)
      return { title: `Payment received${amount != null && cur ? `: ${fmt(amount, cur)}` : ''}`, body: `${item ? `${item}, on ` : 'On '}${on(payload)}.`, tone: 'good', icon: 'money', href: project(payload, 'payments') }
    }
    case 'payment_check': {
      const amount = num(payload, 'amount'), cur = str(payload, 'currency', 3).toUpperCase()
      return { title: 'A payment needs checking', body: `A payment${amount != null && cur ? ` of ${fmt(amount, cur)}` : ''} on ${on(payload)} did not match the price asked. It is not counted as money in. Check it in your payment account.`, tone: 'warn', icon: 'money', href: project(payload, 'payments') }
    }
    case 'subscription_cancelled': return { title: 'A subscription was cancelled', body: `${str(payload, 'item', 60) || 'A plan'} on ${on(payload)}.`, tone: 'warn', icon: 'money', href: project(payload, 'payments') }
    case 'subscription_past_due': return { title: 'A subscription payment is overdue', body: `${str(payload, 'item', 60) || 'A plan'} on ${on(payload)} could not be charged. The customer may need to update their card.`, tone: 'warn', icon: 'money', href: project(payload, 'payments') }
    case 'new_enquiry': {
      const n = num(payload, 'count') ?? 1
      return { title: n > 1 ? `${n} new enquiries` : 'New enquiry', body: `${n > 1 ? 'Visitors sent forms' : 'A visitor sent a form'} on ${on(payload)}. ${n > 1 ? 'They went' : 'It went'} where you connected them.`, tone: 'good', icon: 'mail', href: project(payload) }
    }
    case 'app_error': {
      const n = num(payload, 'count') ?? 1
      const msg = str(payload, 'message', 110)
      return { title: n > 1 ? `Visitors hit an error ${n} times` : 'Visitors hit an error', body: `${msg ? `${msg}. ` : ''}On ${on(payload)}. Open it to fix.`, tone: 'bad', icon: 'bug', href: project(payload) }
    }
    case 'preview_comment': return { title: 'New feedback', body: str(payload, 'message', 140) || 'Someone left feedback on your project.', tone: 'info', icon: 'chat', href: project(payload) }
    case 'build_complete': return { title: 'Build complete', body: 'Your app finished building and is ready to preview.', tone: 'good', icon: 'build', href: project(payload) }
    case 'published': return { title: 'Your project is live', body: str(payload, 'url', 120) || 'It is published.', tone: 'good', icon: 'rocket', href: safeHref(str(payload, 'url', 300)) ?? project(payload) }
    case 'credits_low': { const b = num(payload, 'balance'); return { title: 'Running low on credits', body: b != null ? `You have ${b} credits left. Top up to keep building.` : 'You are running low on credits. Top up to keep building.', tone: 'warn', icon: 'bolt', href: '/pricing' } }
    case 'referral': return { title: 'Referral reward', body: `You earned ${num(payload, 'credits') ?? ''} credits from a referral.`.replace('  ', ' '), tone: 'good', icon: 'gift', href: null }
    case 'weekly_digest': return { title: 'Your week on WyberAi', body: str(payload, 'message', 160) || 'See what you can build this week.', tone: 'info', icon: 'chart', href: null }
    case 'scheduled_agent_skipped': return { title: 'Scheduled agent paused', body: `Skipped: only ${num(payload, 'credits_balance') ?? 0} credits left. Top up to resume.`, tone: 'warn', icon: 'bolt', href: safeHref(str(payload, 'upgrade_url', 200)) ?? '/pricing' }
    case 'scheduled_agent_ran': return { title: 'Your agent ran', body: 'Your scheduled agent just completed a run.', tone: 'info', icon: 'bolt', href: null }
    default: return null
  }
}

/** Whether a type is switched off by the person's choices. Anything not mentioned is on, so a new kind of notice is never silently muted. */
export const isMuted = (prefs: Record<string, boolean> | null | undefined, type: string): boolean => prefs?.[type] === false

export function timeAgo(then: Date, now = Date.now()): string {
  const diff = Math.max(0, now - then.getTime())
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return `${Math.floor(diff / 86_400_000)}d ago`
}
