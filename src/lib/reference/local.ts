// Thinking in the place the person named. A Pune bakery is not a London one: other goods, other units, other money, other habits.
// Found 7 Dec 2026: a Pune bakery was given US dollar software pricing, and nothing told the writer what such a shop sells.
// The Indian bakery list was checked against a long-running Pune bakery's published menu (names of goods only, no prices taken).

import { isIndianPrompt } from '../build-spec/locale'

export const INDIAN_BAKERY_GOODS = [
  'Shrewsbury biscuits', 'butter biscuits (elaichi, jeera)', 'nankhatai', 'khari and masala khari', 'cream rolls', 'mawa cakes', 'plum and tutti-frutti cake',
  'eggless sponge cakes (pineapple, butterscotch, mawa)', 'sweet buns and bun maska', 'brown, white and milk bread', 'pav', 'toast and rusk', 'cheese papdi', 'coconut and ginger biscuits',
]

type Goods = { when: RegExp; label: string; goods: string[]; units: string }
const INDIAN_TRADES: Goods[] = [
  { when: /\b(bakery|bakers?|cake shop|biscuit)\b/i, label: 'a neighbourhood bakery in India', goods: INDIAN_BAKERY_GOODS, units: 'biscuits and khari by weight (200 g, 500 g, 1 kg), cakes and rolls by the piece' },
  { when: /\b(sweet shop|sweets|mithai|halwai)\b/i, label: 'a sweet shop in India', goods: ['kaju katli', 'pedha', 'barfi', 'motichoor ladoo', 'gulab jamun', 'rasgulla', 'soan papdi', 'farsan and namkeen'], units: 'by weight (250 g, 500 g, 1 kg)' },
  { when: /\b(tiffin|mess|dabba)\b/i, label: 'a tiffin service in India', goods: ['full thali tiffin', 'half tiffin', 'roti-sabzi', 'dal and rice', 'sunday special'], units: 'per tiffin, per week or per month' },
  { when: /\b(kirana|grocery|provision|general store)\b/i, label: 'a kirana shop in India', goods: ['atta, rice and dals', 'oil and ghee', 'spices', 'snacks', 'daily essentials'], units: 'by kg, litre or packet' },
]

export function localTrade(prompt: string): Goods | null {
  return isIndianPrompt(prompt) ? INDIAN_TRADES.find(t => t.when.test(prompt)) ?? null : null
}

/** Added to every build's instructions. Short, because it travels with every request. */
export function placeRule(prompt: string): string {
  const rules = ['Write for the place the person named: the goods, names, units, money, hours and customs people there actually use. Never carry over another country\'s defaults.']
  if (isIndianPrompt(prompt)) rules.push('This is for India: money is in rupees (₹), never dollars. Show a price only when the person gave it.')
  const trade = localTrade(prompt)
  if (trade) {
    rules.push(`For ${trade.label}, what is typically sold: ${trade.goods.join(', ')}. Sold ${trade.units}.`)
    rules.push('If the person named their own products, use those and do not add others. If they named none, show these as the range, without prices.')
  }
  return rules.join('\n')
}
