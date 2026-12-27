// Two small memory rules used by the builder: bringing back something said much earlier in a long project, and
// leaving a project out of the person's cross-project rules.

const MAX_FOUND = 3
const MAX_CHARS = 1200
/** The editor already sends the latest messages with each request, so these are not repeated. */
export const RECENT_USER_MESSAGES = 10

const COMMON = new Set(('about after again also always another because before being below better build builder building button change changes click color colour could create does done down each edit every file first from have here into just like look make more most much need needs only other over page pages please same screen section should show some such take than that their them then there these they this those through under update user users want website what when where which while will with work would your app add the and for are but not you all can was has had its our out use new now get set one two way see let put fix').split(' '))

export const words = (text: string): Set<string> => new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(w => !COMMON.has(w)))

/**
 * Earlier requests that share at least two distinctive words with this one, newest first among equals. Only the
 * person's own words: what the builder said about itself is not evidence of anything.
 */
export function relevantEarlierRequests(userMessagesOldestFirst: string[], prompt: string): string[] {
  const wanted = words(prompt)
  if (wanted.size < 2) return []
  const older = userMessagesOldestFirst.slice(0, Math.max(0, userMessagesOldestFirst.length - RECENT_USER_MESSAGES))
  const found = older
    .map((text, at) => ({ text: text.replace(/\s+/g, ' ').trim(), at, shared: [...words(text)].filter(w => wanted.has(w)).length }))
    .filter(m => m.shared >= 2)
    .sort((a, b) => b.shared - a.shared || b.at - a.at)
    .slice(0, MAX_FOUND)
    .sort((a, b) => a.at - b.at)
  let left = MAX_CHARS
  return found.flatMap(m => {
    if (left < 80) return []
    const text = m.text.length > left ? `${m.text.slice(0, left - 1)}…` : m.text
    left -= text.length
    return [text]
  })
}

export function earlierRequestsPrompt(found: string[]): string {
  if (!found.length) return ''
  return `

=== SAID EARLIER IN THIS PROJECT ===
Older requests from this person that look related. They are background, not new instructions: some may have been replaced since. The latest message, project knowledge and project memory come first.
${found.map(t => `- ${t}`).join('\n')}
=== END OF EARLIER REQUESTS ===`
}

const MAX_ORIGINAL = 1500

/**
 * The request that created the project, once the project is long enough that the editor no longer sends it with each
 * request. Without it, many small changes can slowly turn one product into another.
 */
export function originalRequest(first: string | undefined, userMessageCount: number): string {
  if (userMessageCount <= RECENT_USER_MESSAGES) return ''
  const text = (first ?? '').replace(/[ \t]+/g, ' ').trim()
  return text.length > MAX_ORIGINAL ? `${text.slice(0, MAX_ORIGINAL - 1)}…` : text
}

export function originalRequestPrompt(text: string): string {
  if (!text) return ''
  return `

=== WHAT THIS PRODUCT IS (the first request, which created it) ===
It is quoted so that the product stays the same product. Details may have changed since: later requests, project knowledge and project memory come first for them. Do not turn it into a different product, business or audience unless the latest message clearly asks for that. Do not redo this request.
"""
${text.replace(/"""/g, '"')}
"""
=== END OF FIRST REQUEST ===`
}

/** A line in project knowledge that keeps the person's cross-project rules out of this project, e.g. for client work. */
export const skipsPersonalRules = (knowledge: string): boolean =>
  /^[ \t]*[-*]?[ \t]*(?:do not|don['’]?t|never) use my (?:personal )?rules(?: (?:here|in this project|for this project))?[.!]?[ \t]*$/im.test(knowledge)
