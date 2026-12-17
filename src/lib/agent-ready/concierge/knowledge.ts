// What the concierge may know: the business's own facts, what its action list offers, and the text of its pages. Nothing else.
// Built from the files the publish already wrote, so the concierge can only ever repeat what the site itself says.
import type { Facts } from '../facts'
import type { ActionManifest } from '../manifest'

export interface Knowledge {
  name: string
  url: string
  /** Facts as short lines, each with where it was found. */
  facts: string[]
  /** What a visitor may ask the business to do, and what it needs for that. */
  actions: { id: string; title: string; kind: string; fields: { key: string; label: string; type: string; required: boolean; options?: string[] }[] }[]
  /** Whether a request would really reach the owner right now. If not, the concierge must not offer to pass anything on. */
  canPassOn: boolean
  /** The page text (Markdown), cut to a size the model can use. */
  pageText: string
  /** Contact lines the concierge may show a visitor. */
  contact: string[]
}

const MAX_PAGE_TEXT = 6000

export function buildKnowledge(input: { name: string; url: string; facts: Facts | null; manifest: ActionManifest | null; pageMarkdown?: string }): Knowledge {
  const { facts, manifest } = input
  const lines: string[] = []
  const contact: string[] = []
  if (facts) {
    if (facts.name) lines.push(`Name: ${facts.name.value}`)
    if (facts.description) lines.push(`About: ${facts.description.value}`)
    for (const p of facts.phones) { lines.push(`Phone: ${p.value}`); contact.push(`Phone: ${p.value}`) }
    if (facts.whatsapp) { lines.push(`WhatsApp: ${facts.whatsapp.value}`); contact.push(`WhatsApp: ${facts.whatsapp.value}`) }
    for (const e of facts.emails) { lines.push(`Email: ${e.value}`); contact.push(`Email: ${e.value}`) }
    if (facts.address) { lines.push(`Address: ${facts.address.value}`); contact.push(`Address: ${facts.address.value}`) }
    for (const h of facts.hours) lines.push(`Hours: ${h.text}`)
    for (const o of facts.offers) lines.push(`Price: ${o.name}: ${o.from ? 'from ' : ''}${o.amount} ${o.currency}${o.currencyGuessed ? ' (currency not certain)' : ''}`)
  }
  const available = (manifest?.actions ?? []).filter(a => a.available)
  return {
    name: facts?.name?.value || input.name || 'this business',
    url: input.url,
    facts: lines,
    actions: available.map(a => ({ id: a.id, title: a.title, kind: a.kind, fields: a.inputs.map(i => ({ key: i.key, label: i.label, type: i.type, required: i.required, ...(i.options?.length ? { options: i.options } : {}) })) })),
    canPassOn: available.length > 0 && manifest?.delivery?.state === 'owner-notified',
    pageText: (input.pageMarkdown ?? '').slice(0, MAX_PAGE_TEXT),
    contact,
  }
}

/** The addresses the concierge may put in a reply: the site's own, and the contact details it found. Anything else is removed. */
export function allowedLinks(k: Knowledge, facts: Facts | null): string[] {
  const list = [k.url]
  for (const s of facts?.social ?? []) list.push(s.url)
  return list
}
