// Where a visit came from, in the words a business owner uses, from the address of the page that sent the visitor.

const HOSTS: [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$|(^|\.)bing\.com$|duckduckgo\.com$|(^|\.)yahoo\.com$|(^|\.)ecosia\.org$/, 'Search'],
  [/(^|\.)whatsapp\.com$|^wa\.me$/, 'WhatsApp'],
  [/(^|\.)instagram\.com$|^l\.instagram\.com$/, 'Instagram'],
  [/(^|\.)facebook\.com$|^fb\.me$|^l\.facebook\.com$|^m\.facebook\.com$/, 'Facebook'],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, 'LinkedIn'],
  [/(^|\.)twitter\.com$|^t\.co$|^x\.com$/, 'X'],
  [/(^|\.)youtube\.com$|^youtu\.be$/, 'YouTube'],
  [/(^|\.)reddit\.com$/, 'Reddit'],
  [/(^|\.)t\.me$|(^|\.)telegram\.org$/, 'Telegram'],
  [/(^|\.)mail\.google\.com$|(^|\.)outlook\.live\.com$|(^|\.)mail\.yahoo\.com$/, 'Email'],
]

export function sourceOf(referrer: string | null | undefined): string {
  if (!referrer) return 'Direct'
  let host = ''
  try { host = new URL(referrer, 'https://x.invalid').hostname.toLowerCase() } catch { return 'Other' }
  if (!host || host === 'x.invalid') return 'Direct'
  // Mail sites are checked before the wider Google pattern would swallow them.
  if (HOSTS[9][0].test(host)) return 'Email'
  for (const [re, label] of HOSTS) if (re.test(host)) return label
  return host.replace(/^www\./, '')
}
