// A generated site hides its enquiry form and contact buttons until the owner's WhatsApp number or email is filled in.
// That is right (a form that sends nowhere would be worse), but it must be said, and a number given elsewhere must count.

type FileVal = { content?: string } | string
const text = (v: FileVal) => (typeof v === 'string' ? v : v?.content ?? '')

const GATED = /const hasContact = hasWa \|\| hasMail/
const OWNER = /export const OWNER = \{[\s\S]*?\}(?=\s*(?:;|\n|$))/
const blank = (block: string, key: string) => new RegExp(`\\b${key}:\\s*(""|'')`).test(block)

export function hasNoContact(files: Record<string, FileVal>): boolean {
  const all = Object.values(files).map(text)
  if (!all.some(t => GATED.test(t))) return false
  const owner = all.map(t => t.match(OWNER)?.[0]).find(Boolean)
  return Boolean(owner) && blank(owner!, 'whatsapp') && blank(owner!, 'email')
}

/** The files to change so the site's own form uses this number. Only fills an empty value. */
export function fillOwnerWhatsApp(files: Record<string, FileVal>, number: string): Record<string, string> {
  for (const [path, v] of Object.entries(files)) {
    const source = text(v)
    const owner = source.match(OWNER)?.[0]
    if (owner && blank(owner, 'whatsapp')) return { [path]: source.replace(owner, () => owner.replace(/\bwhatsapp:\s*(""|'')/, `whatsapp: ${JSON.stringify(number)}`)) }
  }
  return {}
}
