// Finds what an app already sells, so the Payments form can be filled in from it instead of typed again. Generated stores keep their products as
// plain objects ({ id, name, price }). This reads those; it never decides a price on the server: the owner reviews and confirms every row.
type FileVal = { content?: string } | string | undefined
const text = (v: FileVal) => (typeof v === 'string' ? v : v?.content ?? '')
const CODE = /\.(tsx?|jsx?)$/i
const NOISE = /(^|\/)(node_modules|dist|build|\.next|docs)\/|\.(test|spec)\.[jt]sx?$|(^|\/)src\/lib\/app-functions\.ts$/

export interface FoundItem { name: string; price: number }

const NAME = /\b(?:name|title)\s*:\s*(['"`])([^'"`\n]{1,80})\1/
const PRICE = /\bprice\s*:\s*['"`]?(?:[₹$€£]|Rs\.?\s?)?\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)['"`]?/

/** Products found in the code: objects with a name or title and a price. First sighting of a name wins; at most 30. */
export function findItems(files: Record<string, FileVal>): FoundItem[] {
  const seen = new Map<string, FoundItem>()
  for (const [path, v] of Object.entries(files || {})) {
    if (!CODE.test(path) || NOISE.test(path)) continue
    for (const block of text(v).matchAll(/\{[^{}]{1,600}\}/g)) {
      const name = NAME.exec(block[0])?.[2]?.trim()
      const raw = PRICE.exec(block[0])?.[1]
      if (!name || !raw) continue
      const price = Number(raw.replace(/,/g, ''))
      if (!Number.isFinite(price) || price <= 0 || price > 10_000_000) continue
      const key = name.toLowerCase()
      if (!seen.has(key)) seen.set(key, { name, price })
      if (seen.size >= 30) return [...seen.values()]
    }
  }
  return [...seen.values()]
}
