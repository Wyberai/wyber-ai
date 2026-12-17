// The Actions panel in Developer mode: one-click jobs grouped by what the person is trying to do.
// Prices are credits per run. Every action reads the project or its published address and writes a report;
// none of them changes the project unless the person saves the result.
// Existing prices are not touched: security-scan and seo-scan keep their own prices in lib/credits.ts.

export type ActionGroup = 'security' | 'marketing' | 'quality' | 'ship' | 'data'

export interface ActionDef {
  id: string
  group: ActionGroup
  label: string
  /** One line on the card. */
  blurb: string
  credits: number
  /** How it works, shown before the person confirms. */
  how: string
  /** Needs the project to be published so there is a real address to look at. */
  needsPublished?: boolean
  /** Uses an AI model, so the result can differ between runs. */
  ai?: boolean
  /** Already built elsewhere: the card opens that panel instead of running here. */
  opens?: 'security' | 'seo'
}

export const GROUPS: { id: ActionGroup; label: string; blurb: string }[] = [
  { id: 'security', label: 'Security', blurb: 'Find what an attacker would find first.' },
  { id: 'ship', label: 'Ship', blurb: 'Before you put it in front of people.' },
  { id: 'quality', label: 'Quality', blurb: 'The things users notice when they are missing.' },
  { id: 'marketing', label: 'Marketing', blurb: 'Get it seen and shared.' },
  { id: 'data', label: 'Data', blurb: 'Realistic content to test with.' },
]

export const ACTIONS: ActionDef[] = [
  {
    id: 'attack', group: 'security', label: 'Attack my app', credits: 150, needsPublished: true,
    blurb: 'See your live app the way an attacker does.',
    how: 'Makes a small number of ordinary requests to your published address: security headers, files that should not be public (.env, .git, source maps), keys shipped in the browser code, cross-site rules, cookies and error pages. It never logs in, never guesses passwords and sends no heavy traffic. It only ever looks at the address WyberAi published for this project.',
  },
  { id: 'security-beast', group: 'security', label: 'Security Beast (16 checks)', credits: 100, opens: 'security', blurb: 'Read your code against 16 security checks, then apply the fixes.', how: 'Opens the existing scan.' },
  {
    id: 'secrets-sweep', group: 'security', label: 'Secrets sweep', credits: 40,
    blurb: 'Find keys, tokens and passwords written into your project.',
    how: 'Reads every file for key formats (Stripe, AWS, OpenAI, GitHub, database strings), committed .env files, secrets placed in the public folder, and secret-looking values in browser-exposed variables.',
  },
  {
    id: 'deps-audit', group: 'security', label: 'Dependency audit', credits: 60,
    blurb: 'Check your packages against a public vulnerability list.',
    how: 'Reads package.json and asks the OSV public vulnerability database about each package version. If the database cannot be reached, it says so and checks for risky patterns only.',
  },
  {
    id: 'auth-review', group: 'security', label: 'Sign-in and access review', credits: 60,
    blurb: 'Find routes and pages anyone can reach.',
    how: 'Reads your API routes and pages for missing sign-in checks, missing owner checks on data, admin pages with no guard, and client-only protection.',
  },
  {
    id: 'business-ready', group: 'ship', label: 'Ready for customers?', credits: 60,
    blurb: 'Can a stranger find you, trust you, reach you, pay and be remembered?',
    how: 'Reads your project along the path a customer takes: published address, page title, privacy and refund terms, a way to contact you, made-up details left on the page, whether payment is connected, and whether what people enter reaches you and is protected.',
  },
  {
    id: 'browser-run', group: 'quality', label: 'Run it in a real browser', credits: 80, needsPublished: true,
    blurb: 'Open the published app on a phone and a desktop and press its buttons.',
    how: 'Opens your published page in a test browser at phone and desktop width, records script errors and empty screens, measures sideways overflow and presses up to eight buttons on each. It never presses anything that sounds like it pays, orders, sends or deletes.',
  },
  {
    id: 'traffic-ready', group: 'ship', label: 'Can it take a crowd?', credits: 80,
    blurb: 'What happens when thousands of people visit.',
    how: 'Reads your code for what breaks first under load (unlimited queries, no caching, large images, data kept in the browser, unprotected endpoints), and if the app is published, measures real response time, compression and caching on your address with a handful of requests. It is not a load test.',
  },
  {
    id: 'env-doctor', group: 'ship', label: 'Environment doctor', credits: 20,
    blurb: 'Every variable your app needs, and which are missing.',
    how: 'Finds each environment variable the code reads, checks it against .env.example, and flags names that would expose a secret to the browser.',
  },
  {
    id: 'cost-estimate', group: 'ship', label: 'Running cost estimate', credits: 40,
    blurb: 'What it costs to run at 100, 1,000 and 10,000 visitors.',
    how: 'Looks at which services the code calls (database, AI, email, payments, storage) and gives a range for each at three traffic levels. These are estimates from public price pages, not a quote.',
  },
  {
    id: 'payments-ready', group: 'ship', label: 'Payments readiness', credits: 40,
    blurb: 'Does your shop really take money, or only look like it?',
    how: 'Reads your code and tells you in plain words whether anyone can actually pay: a fake Pay button that shows success, card-number fields, Buy buttons for items that are not in your price list, a missing connection, or payments that are not set up. It does not move money.',
  },
  {
    id: 'release-notes', group: 'ship', label: 'Release notes', credits: 50, ai: true,
    blurb: 'What changed since your last saved version, in plain words.',
    how: 'Compares the project with its most recent saved version, lists every file added, removed or changed, and an AI model writes a short dated changelog entry from that difference. It adds the entry to the top of CHANGELOG.md. Every build and every Save Snapshot leaves something to compare with.',
  },
  { id: 'restore-point', group: 'ship', label: 'Named restore point', credits: 5, blurb: 'Save a version you can return to before a risky change.', how: 'Saves the project as it is now, under a name you choose, in your version history.' },
  {
    id: 'a11y', group: 'quality', label: 'Accessibility check', credits: 40,
    blurb: 'Labels, alt text, headings and focus, from your code.',
    how: 'Reads your pages for images without alt text, form fields without labels, buttons without names, heading order, missing page language and removed focus outlines.',
  },
  {
    id: 'links-forms', group: 'quality', label: 'Links and forms', credits: 40,
    blurb: 'Dead links, empty handlers and forms that go nowhere.',
    how: 'Reads your pages for links that point nowhere, routes that do not exist, buttons with no action and forms that never submit.',
  },
  {
    id: 'responsive', group: 'quality', label: 'Phone and tablet fit', credits: 40,
    blurb: 'Will it fit a small screen?',
    how: 'Reads your styles for a missing viewport tag, fixed widths wider than a phone, tiny tap targets, text too small to read and layouts with no small-screen rules.',
  },
  {
    id: 'tests-gen', group: 'quality', label: 'Write tests and CI', credits: 100, ai: true,
    blurb: 'Adds a test file and a CI workflow to your project.',
    how: 'An AI model reads your code and writes tests for its main logic plus a GitHub Actions workflow that runs them. The tests are not run here, so run them once you download or push the project.',
  },
  { id: 'seo-beast', group: 'marketing', label: 'SEO and AI-search scan (18 checks)', credits: 100, opens: 'seo', blurb: 'Sitemap, meta tags and AI-search readiness.', how: 'Opens the existing scan.' },
  {
    id: 'launch-kit', group: 'marketing', label: 'Launch kit', credits: 80, ai: true,
    blurb: 'Product Hunt, LinkedIn, X and a press release draft.',
    how: 'An AI model writes launch copy from what your project actually does, using only facts found in your files. It adds the drafts to docs/launch in your project. Read every line before you post.',
  },
  {
    id: 'data-ready', group: 'data', label: 'Data readiness', credits: 40,
    blurb: 'Is your data saved, shared and protected, or just for show?',
    how: 'Reads your code and schema and tells you in plain words where your data really lives: a real database with sign-in, a form that only sends records in, one browser on one device, or sample data typed into the code. Then checks the tables for row-level security, owner columns, open policies and saves that would be refused.',
  },
  {
    id: 'privacy-map', group: 'data', label: 'Personal data map', credits: 40,
    blurb: 'What personal data your app collects, where it goes, and which privacy basics are missing.',
    how: 'Reads your code and schema files for form fields, saved records and table columns that hold personal details, the outside services that see visitors (analytics, maps, fonts, chat), and whether a privacy policy, consent notice and delete or export option exist. Saves docs/wyber/PRIVACY_MAP.md. No AI model is used, so the result is the same every time. It is a map to work from, not legal advice.'
  },
  {
    id: 'team-crm', group: 'data', label: 'Add team, CRM and client portal', credits: 100,
    blurb: 'Staff and client sign-in, a client list with deals and notes, and a page for each client.',
    how: 'Adds ready-made screens and a database script to your project, using the database already connected. No AI writes them. Your own screens are not changed: staff open the app with #/team, clients with #/portal. The database rules decide who sees what. You run the script once in Supabase.',
  },
  {
    id: 'seed-data', group: 'data', label: 'Realistic sample data', credits: 60, ai: true,
    blurb: 'Sample records that fit your tables.',
    how: 'An AI model reads your data shapes and writes a seed file with realistic sample records, so your app does not open empty.',
  },
]

export const actionById = (id: string): ActionDef | undefined => ACTIONS.find(a => a.id === id)

/** What an action costs. Throws for an id that is not in the list, so a typo can never charge or run something else. */
export function actionCost(id: string): number {
  const a = actionById(id)
  if (!a) throw new Error(`Unknown action: ${id}`)
  return a.credits
}

export const RUNNABLE_IDS = ACTIONS.filter(a => !a.opens).map(a => a.id)
