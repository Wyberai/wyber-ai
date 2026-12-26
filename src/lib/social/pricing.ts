// What Social Studio and Competitor Watch charge. One rule (founder's decision, 26 Dec 2026): about three times what the
// thing costs us, counted at our cheapest credit. Media has a price known before it is made; text work is shown as a range
// first and charged by what it actually used, never above the top of that range.

export const CREDIT_USD = 0.039
export const MARKUP = 3
export const SEARCH_USD = 0.01

export const creditsFor = (costUsd: number): number => (costUsd > 0 ? Math.max(1, Math.ceil((costUsd * MARKUP) / CREDIT_USD - 1e-9)) : 0)

export interface Estimate { from: number; to: number }
/** `to` is also the most that can ever be charged for one run. */
export const ESTIMATES = {
  suggest: { from: 1, to: 2 },
  rewrite: { from: 1, to: 1 },
  research: { from: 3, to: 8 },
} satisfies Record<string, Estimate>
