// Where the person is, as far as the browser says: used so examples and phone-number handling fit them. A man in Texas should not be shown
// "Navrangpura, Ahmedabad" as an example, and a US number must never get an Indian country code put in front of it. Pure; nothing is stored.

export type Region = 'IN' | 'US' | 'GB' | 'AE' | 'OTHER'

/** From the browser's time zone and language. Unknown is OTHER, which assumes nothing about phone numbers or places. */
export function regionFrom(timeZone?: string, language?: string): Region {
  const tz = timeZone ?? ''
  const lang = language ?? ''
  if (/^Asia\/(Kolkata|Calcutta)$/.test(tz)) return 'IN'
  if (tz === 'Asia/Dubai') return 'AE'
  if (tz === 'Europe/London') return 'GB'
  if (/^(America|US)\//.test(tz) || tz === 'Pacific/Honolulu') return /^en/i.test(lang) || lang === '' ? 'US' : 'OTHER'
  if (/^en-IN$|^hi\b|^gu\b|^mr\b|^ta\b|^te\b|^kn\b|^bn\b|^pa\b/i.test(lang) && tz === '') return 'IN'
  return 'OTHER'
}

export function browserRegion(): Region {
  try { return regionFrom(Intl.DateTimeFormat().resolvedOptions().timeZone, typeof navigator !== 'undefined' ? navigator.language : '') } catch { return 'OTHER' }
}

export interface FactsExamples { name: string; area: string; phone: string; phoneLabel: string; hours: string }

/** Example text for the "make it yours" form. Made-up and local to the region; the unknown case names no place at all. */
export function factsExamples(region: Region): FactsExamples {
  switch (region) {
    case 'IN': return { name: 'e.g. Sharma Home Services', area: 'e.g. Navrangpura, Ahmedabad', phone: 'e.g. 98765 43210', phoneLabel: 'WhatsApp number (for the message button)', hours: 'e.g. Mon to Sat, 10am to 7pm' }
    case 'US': return { name: 'e.g. Riverside Home Services', area: 'e.g. Downtown, Austin', phone: 'e.g. (512) 555 0123', phoneLabel: 'Phone or WhatsApp number (for the contact button)', hours: 'e.g. Mon to Fri, 9am to 5pm' }
    case 'GB': return { name: 'e.g. Camden Home Services', area: 'e.g. Camden, London', phone: 'e.g. 020 7946 0123', phoneLabel: 'Phone or WhatsApp number (for the contact button)', hours: 'e.g. Mon to Fri, 9am to 5:30pm' }
    case 'AE': return { name: 'e.g. Marina Home Services', area: 'e.g. Al Barsha, Dubai', phone: 'e.g. 50 123 4567', phoneLabel: 'Phone or WhatsApp number (for the contact button)', hours: 'e.g. Sun to Thu, 9am to 6pm' }
    default: return { name: 'e.g. the name on your shop front', area: 'e.g. your neighbourhood and city', phone: 'e.g. +1 512 555 0123 (with country code)', phoneLabel: 'Phone or WhatsApp number, with country code', hours: 'e.g. Mon to Fri, 9am to 5pm' }
  }
}
