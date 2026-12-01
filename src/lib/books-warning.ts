// An app that records money looks finished long before its figures can be trusted. After the first build of one, the owner
// is told once. It states only what is true of every such build: nobody has checked its figures.

const ABOUT_BOOKS = /\b(accounting|accountancy|book-?keeping|ledgers?|double[- ]entry|balance sheet|trial balance|profit (and|&) loss|gstin|gst|cgst|sgst|igst|vat returns?|tax invoices?)\b|\b(expenses?|sales|purchases?|income|business)\s+(and|&)\s+accounts\b|\b(my|our|company|shop|business)\s+accounts\b/i
// A site that advertises an accountant is not a set of books.
const ONLY_A_SITE = /\b(web ?site|landing page|portfolio|brochure)\b/i

export const BOOKS_WARNING = 'Before you use this for real money: nobody has checked its tax or accounting figures. Try a few bills whose answers you already know, including the tax split, what is still owed and the profit, and have an accountant check them. Also test whether your data is still there on a second device, and whether a second person sees only what they should.'

export function isBooksRequest(request: string, projectType?: string): boolean {
  if (projectType === 'website') return false
  const text = String(request ?? '')
  return ABOUT_BOOKS.test(text) && !ONLY_A_SITE.test(text)
}
