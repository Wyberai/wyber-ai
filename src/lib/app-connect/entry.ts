// What a visitor sent, reduced to short plain text. Anything that looks like a secret or a card never goes on.

export interface Entry { fields: Record<string, string>; name?: string; email?: string; phone?: string; message?: string }

export const NEVER = /pass(word|code)?|pwd|card|cvv|cvc|expir|otp|\bpin\b|token|secret|ssn|aadha?ar|\bpan\b|account.?(no|number)|ifsc|iban/i
export const looksLikeCard = (v: string) => {
  const d = v.replace(/[\s-]/g, '')
  if (!/^\d{13,19}$/.test(d)) return false
  let sum = 0
  for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9 } sum += n }
  return sum % 10 === 0
}
/** What one entry may hold. Published to agents in the action list. */
export const ENTRY_LIMITS = { fields: 20, keyLength: 40, valueLength: 500 } as const
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max)

export function cleanEntry(raw: unknown): Entry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const fields: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, ENTRY_LIMITS.fields)) {
    if (typeof v !== 'string') continue
    const key = clean(k, ENTRY_LIMITS.keyLength)
    const value = clean(v, ENTRY_LIMITS.valueLength)
    if (!key || !value || NEVER.test(key) || looksLikeCard(value)) continue
    fields[key] = value
  }
  const find = (name: RegExp) => Object.entries(fields).find(([k]) => name.test(k))?.[1]
  const email = Object.values(fields).find(v => /^[^\s@<>,;]+@[^\s@<>,;]+\.[A-Za-z]{2,}$/.test(v))
  const phone = (find(/phone|mobile|whats ?app|contact.?(no|number)/i) ?? '').replace(/[^\d+]/g, '')
  const entry: Entry = {
    fields,
    name: find(/^(your )?(full ?)?name$|^name|first.?name/i),
    email,
    phone: phone.length >= 7 && phone.length <= 16 ? phone : undefined,
    message: find(/message|note|enquiry|query|requirement|comment|details/i),
  }
  // A lone search box or a one-word toggle is not an enquiry.
  return entry.email || entry.phone || entry.message || (entry.name && Object.keys(fields).length > 1) ? entry : null
}
