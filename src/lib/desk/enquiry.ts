// What the public enquiry form may send. Anyone can post it, and the name goes into an email, so it is strict. Pure.

import { normalizeEmail } from '@/lib/crm/contact'
import { BUDGETS, TIMELINES } from './rules'

export const COUNTRIES = ['UAE', 'India', 'United States', 'Other'] as const

export interface Enquiry {
  name: string; email: string; phone: string | null; company: string | null; country: string | null
  need: string; budget: string | null; timeline: string | null
}

const line = (v: unknown, max: number) => String(v ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
const oneOf = (v: unknown, allowed: readonly string[]) => (allowed.includes(String(v)) ? String(v) : null)

export function readEnquiry(body: Record<string, unknown>): { ok: true; enquiry: Enquiry } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error })
  const name = line(body.name, 80)
  // Letters only, and no "word.word": a mail app would turn that into a link in an email we send.
  if (!name || !/^[\p{L}\p{M}'’ .-]+$/u.test(name) || /\p{L}\.\p{L}/u.test(name)) return no('Please enter your name, using letters only.')
  const email = normalizeEmail(line(body.email, 120))
  if (!email) return no('Please enter a valid email address.')
  const phone = line(body.phone, 30)
  const digits = phone.replace(/\D/g, '')
  if (phone && (!/^[+\d\s()-]+$/.test(phone) || digits.length < 8 || digits.length > 15)) return no('That phone number does not look right.')
  const company = line(body.company, 120)
  if (/https?:|www\./i.test(company)) return no('Enter the company name, not a link.')
  const need = line(body.need, 800)
  if (need.length < 10) return no('Tell us a little about what you want built.')
  return { ok: true, enquiry: { name, email, phone: phone || null, company: company || null, country: oneOf(body.country, COUNTRIES), need, budget: oneOf(body.budget, BUDGETS), timeline: oneOf(body.timeline, TIMELINES) } }
}
