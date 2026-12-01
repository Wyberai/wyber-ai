// "Create a water droplet using HTML" asks for a water droplet, not a website. A first build like this skips the website
// rules, the templates, the design extras and the checks that add missing sections. Safe for the browser.
//
// It errs on the side of the normal build: a request counts only when it is short, starts by asking for something to be
// made, names no kind of product or business, and says in words that only that thing is wanted.

const MAX_CHARS = 240
const MAX_WORDS = 35

const OPENING = /^(?:(?:please|pls|hey|hi)[,!]?\s+)?(?:(?:can|could|would) you\s+(?:please\s+)?)?(?:create|make|draw|build|show|animate|design|generate|write|code|give me|i want|i need|just|only)\b/i

/** Words that mean a whole product or business is wanted, however the request is phrased. */
const PRODUCT = /\b(web ?sites?|web ?pages?|home ?page|landing|pages|screens?|sections?|business|company|shop|store|apps?|applications?|dashboards?|portals?|platforms?|systems?|tool for|clinic|restaurant|school|portfolio|blog|saas|crm|erp|services?|agency|brand|products?|bookings?|orders?|customers?|clients?|users?|log ?in|sign ?(?:in|up)|accounts?|database|payments?|checkout|cart|admin|tracker|manager|management)\b/i

/** The person says how narrow it is, or names the drawing technique the one thing should be made with. */
const NARROW = /\b(?:using|with|in)\s+(?:only\s+|just\s+|pure\s+|plain\s+|simple\s+)?(?:html5?|css3?|svg|canvas)(?:\s*(?:and|,|\+|&|\/)\s*(?:html5?|css3?|svg|canvas|javascript|js))*(?:\s+only)?\b|\bnothing else\b|\b(?:just|only)\s+(?:a|an|one|the|that|this)\b|\bjust that\b|\bonly that\b/i

export function isExactRequest(prompt: string): boolean {
  const text = String(prompt ?? '').replace(/\s+/g, ' ').trim()
  if (!text || text.length > MAX_CHARS || text.split(' ').length > MAX_WORDS) return false
  return OPENING.test(text) && NARROW.test(text) && !PRODUCT.test(text)
}

/** Replaces the long product-building instructions for an exact request. `outputRule` is how files must be written. */
export const exactSystemPrompt = (outputRule: string): string => `You make exactly the one thing a person asks for, as a small React and TypeScript app for a Vite preview.

RULES
1. Build only what was asked. No navigation, header, hero, footer, sections, marketing text, buttons, forms, sample data or extra pages unless the request names them.
2. If the request names a technique, such as HTML, CSS, SVG or canvas, use that technique for the thing itself, inside the React component. Do not draw it with an image or an outside library.
3. Put it in src/App.tsx, with a default export. Add src/index.css only if the styles need it. Add no other files.
4. Make it fill the screen sensibly and centred, on a phone and a computer, on a plain background that suits it.
5. Make the thing itself well: that is the whole job. Respect the visitor's reduced-motion setting if it moves.
6. No outside requests, no secret keys, no tracking.
${outputRule}`
