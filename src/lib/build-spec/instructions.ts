// What the owner asks us to DO while building is not what the business IS. "Create a website for a kirana store with all demo data"
// planned an event site (live, 29 Nov 2026) because "demo" is also an event word. Anything that reads a brief for MEANING (the kind of
// product, the industry) reads it through this first. The writer still gets the full brief.

const TECH = '(?:js|javascript|typescript|tailwind(?:\\s?css)?|react|css|html|next\\.?js)'

const INSTRUCTIONS: RegExp[] = [
  // "all demo data", "sample products", "dummy content"
  /\b(?:(?:with|using|use|add|include|and)\s+)?(?:(?:all|some|the)\s+(?:of\s+)?(?:the\s+)?)?(?:demo|sample|dummy|mock|fake|placeholder|seed)\s+(?:data|content|products?|items?|entries|records?|text|images?|photos?)\b/gi,
  // "latest features of js and tailwind", "modern React"
  new RegExp(`\\b(?:latest|modern|newest)\\s+(?:features?\\s+(?:of|in|from)\\s+)?${TECH}(?:\\s*(?:and|,|&|\\+)\\s*${TECH})*(?:\\s+features?)?`, 'gi'),
  // "great graphics", "stunning animations"
  /\b(?:great|good|amazing|awesome|beautiful|stunning|nice|cool|best|rich|premium|modern)\s+(?:graphics|visuals?|animations?|ui|ux)\b/gi,
]

export function stripBuildInstructions(prompt: string): string {
  return INSTRUCTIONS.reduce((p, re) => p.replace(re, ' '), prompt || '').replace(/[ \t]{2,}/g, ' ').trim()
}
