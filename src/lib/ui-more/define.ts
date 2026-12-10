// How a piece of the extra component library is written down: its gallery entry and its source together, so the two cannot drift apart.
// The source goes into the UI kit file (src/wyber-ui.tsx) that every project can import from, so adding a piece needs no new plumbing.
//
// RULES for the source (the same as the kit's): it lives in a String.raw template, so NO backticks and NO dollar-brace sequences. Colours come only
// from the semantic tokens (bg-primary, text-muted-foreground, border-border ...). Icons come from the aliased imports in index.ts (IcCheck ...).

/** Which kind of web project a piece suits. Phone apps have their own set (native-blocks.ts). */
export type WebKind = 'website' | 'app' | 'saas'

/** The kinds of component, in the order the gallery lists them. Small pieces first, then page sections, then product screens. */
export const WEB_CATEGORIES = [
  // small pieces for any project
  'Buttons', 'Badges and labels', 'Backgrounds', 'Loaders and progress', 'Avatars and people',
  // sections for websites and for the marketing pages of software
  'Pricing', 'Testimonials', 'Numbers and results', 'Logos and trust', 'Team', 'Blog and news', 'Galleries and work', 'Menus and listings',
  'Banners and notices', 'Navigation', 'Newsletter and sign-up', 'Comparison', 'Integrations', 'Timeline and history', 'Maps and visit',
  // screens inside a web app or a piece of software
  'Dashboard', 'Tables and lists', 'Charts', 'App forms and inputs', 'App navigation', 'Feedback and states', 'Onboarding', 'Settings and billing',
  'Messaging and activity', 'Calendar and tasks', 'Commerce and orders',
] as const
export type PieceCategory = (typeof WEB_CATEGORIES)[number]

export interface PieceMeta {
  id: string
  label: string
  category: PieceCategory
  kinds: WebKind[]
  /** What applying it costs: 2 for a small piece up to 10 for a whole section. */
  credits: number
  blurb: string
  /** The JSX that renders it with sample content. */
  usage: string
}

export interface Piece { meta: PieceMeta; source: string }

export const piece = (meta: PieceMeta, source: string): Piece => ({ meta, source })

export const ALL_WEB: WebKind[] = ['website', 'app', 'saas']
export const MARKETING: WebKind[] = ['website', 'saas']
export const PRODUCT: WebKind[] = ['app', 'saas']
