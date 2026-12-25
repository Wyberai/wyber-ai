// The web-app prompt, cleaned and extended for new builds (switch: ALIVE_PROMPT=on).
// The long-standing prompt collected rules that contradict each other (two output formats, two file orders, "start empty"
// against "show sample data", simulated connectors against "claim nothing you did not build", website effects that later
// blocks ban). This cuts or rewords those and adds what a 2026 app should do. Every cut and reword is found by its own
// text; anything not found is returned in `missed`, and alive-prompt.test.ts fails if the live prompt drifts.

import { isIndianPrompt } from './build-spec/locale'

// Only for projects on the new stack (lib/web-stack): these rules ask for 3D, which the old stack's preview cannot load.
export function alivePromptEnabled(projectType: string | null | undefined, webStack: unknown): boolean {
  return process.env.ALIVE_PROMPT === 'on' && webStack === 2 && !['mobile', 'website', 'saas'].includes(projectType ?? '')
}

// The owner's country from the request's IP, so a request that names no place is not priced in dollars by guess.
const PLACES: Record<string, [string, string]> = {
  IN: ['India', '₹'], US: ['the United States', '$'], GB: ['the United Kingdom', '£'], AE: ['the United Arab Emirates', 'AED'],
  SA: ['Saudi Arabia', 'SAR'], QA: ['Qatar', 'QAR'], KW: ['Kuwait', 'KWD'], OM: ['Oman', 'OMR'], SG: ['Singapore', 'S$'], AU: ['Australia', 'A$'],
  NZ: ['New Zealand', 'NZ$'], CA: ['Canada', 'C$'], ZA: ['South Africa', 'R'], NG: ['Nigeria', '₦'], KE: ['Kenya', 'KSh'], PK: ['Pakistan', 'Rs'],
  BD: ['Bangladesh', '৳'], LK: ['Sri Lanka', 'Rs'], NP: ['Nepal', 'Rs'], MY: ['Malaysia', 'RM'], ID: ['Indonesia', 'Rp'], PH: ['the Philippines', '₱'],
  DE: ['Germany', '€'], FR: ['France', '€'], ES: ['Spain', '€'], IT: ['Italy', '€'], NL: ['the Netherlands', '€'], IE: ['Ireland', '€'], PT: ['Portugal', '€'],
  BR: ['Brazil', 'R$'], MX: ['Mexico', 'MX$'], JP: ['Japan', '¥'],
}

export function ownerNote(country: string | null | undefined, request: string): string {
  const place = isIndianPrompt(request) ? PLACES.IN : PLACES[(country ?? '').toUpperCase()]
  if (!place) return ''
  return `\n\nTHE OWNER'S COUNTRY: ${place[0]}. Unless the request names another country or currency, price everything in ${place[1]}, with amounts that are realistic there, and use its date and number formats. Keep the currency a setting.`
}

// [from, up to but not including, what goes in its place]
type Cut = [string, string, string]
const CUTS: Cut[] = [
  ['AI-SLOP BAN LIST', 'THE DESIGN SYSTEM —', `NEVER: a purple gradient on white, emoji as icons, generic copy ("Welcome to", "Transform your workflow"), invented claims about the business, mixed icon sets.

`],
  ['- Brand flourishes (gradients', '- CONTRAST IS NON-NEGOTIABLE', ''],
  ['WEB APP SIGNATURE PATTERNS', 'MANDATORY QUALITY BOILERPLATE', `INTERACTION PATTERNS
Use what the job needs. Keyboard shortcuts, inline editing, a split list and detail view and a search palette are welcome where they help; none is required. Never show a sync or saving status for something you did not build.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`],
  ['ANIMATION EASING — mandatory', 'CRAFT — what makes it look senior', ''],
  ['- IMAGERY — REAL images', '- Charts (Recharts): theme them', `- IMAGERY: only where a picture shows the real thing (a product, a dish, a room). Write <img src="{{wyber-image: <art-directed prompt> | <ratio>}}" alt="..." /> with the whole token as a literal string. Never a hero or decorative picture above a working screen, never stock URLs.
`],
  ['VISUAL POLISH — AGENCY LEVEL', 'RESPONSIVE:', ''],
  ['STEP 1 — COMMIT TO A PLAN', '━━━ PRE-INSTALLED FILES', `Write leaf files first, then the files that import them, App.tsx last. Never import a file you have not written. Write no narration between files.

`],
  ['━━━ PRE-INSTALLED FILES', '━━━ RULE #1', ''],
  ['━━━ RULE #1', '━━━ RULE #2', 'COMPLETENESS: every import has a file, and no screen is a stub.\n\n'],
  ['SPARKLINE IN EVERY KPI CARD', 'KANBAN BOARD (', ''],
  ['REAL-TIME SIMULATION (for live dashboards)', '━━━ RULE #6', ''],
  ['OUTPUT FORMAT\n', '\nSECURITY\n', `DATA-HEAVY SCREENS: any list or table can be searched and filtered, and exports what is filtered as CSV.
FEATURE COMPLETENESS: every feature the user named is built and working. No "Coming soon".

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`],
]

// [the text as it stands, what replaces it]
const REWORDS: [string, string][] = [
  ['MOTION: Reveal, Stagger and StaggerItem only, one quiet reveal per section.', 'MOTION: follow ALIVE, INTERACTIVE AND CURRENT further down. The one live 3D view of a real place or object is not decoration and is allowed.'],
  ['- UX character: KEYBOARD-FIRST. Power users never leave the keyboard. Every action has a shortcut.', '- UX character: fast and direct. The common job takes two taps.'],
  ['- Signature patterns: drag-and-drop task boards / Kanban; inline editing (click-to-edit in place, not open-modal); multi-select + bulk actions; split-pane layouts (list left, detail right); undo/redo (Cmd+Z); filter chips that stack; real-time sync status indicator ("Synced 2s ago" ✓)', '- Patterns to draw on: drag to move, edit in place, bulk actions, list and detail, undo, filter chips.'],
  ['• Sidebar: hidden on mobile, shown as off-canvas drawer on lg+. Add hamburger button to header on mobile.', '• Navigation: sidebar from 1024px up, bottom tab bar on phones.'],
  ['- ALIVE BY DEFAULT — static UI is forbidden: every landing/marketing section enters with <Reveal> (grids/lists with <Stagger>+<StaggerItem>) from the Wyber UI Kit; big numbers use <AnimatedNumber>; kit Buttons already carry spring hover/press physics. Subtle and physical, never gratuitous — no bouncing logos.', '- ALIVE: the app responds to every action (see ALIVE, INTERACTIVE AND CURRENT).'],
  [', loading skeletons (shimmer, not animate-pulse — see VISUAL POLISH below), and toasts', ', loading states where something really loads, and toasts'],
  ['4. Motion: Reveal, Stagger, StaggerItem and AnimatedNumber only, one quiet reveal per section, never on every element.', '4. Page entry: Reveal, Stagger and AnimatedNumber, sparingly. Action motion, drag and 3D use framer-motion and three directly.'],
  ['ALL useState in App.tsx. Pass data as props, handlers as callbacks. Max 2 levels. No Context/Redux.', 'Records live in src/lib/db.ts; screens read them through it. Screen state stays near the screen that uses it. No Redux.'],
  ['NEVER reference undeclared variables. ALL data inline as useState initial values.', 'NEVER reference undeclared variables. Records come from src/lib/db.ts; sample records are seeded there.'],
  ['8-15 records. Diverse names (Sarah Chen, Marcus Rivera, Priya Sharma, James O\'Brien). Real companies (Horizon Labs, Vertex Systems, Meridian Health, Atlas Digital). Numbers with decimals ($47,832.50, 94.3%, 2.1x). Mixed statuses. Dates in 2025-2026. KPIs with context: "+12.3% vs last month".', 'Sample records look like this trade in the owner\'s country: plausible names, prices and times, mixed statuses, dated around today. Never real company names.'],
  ['Must include: search filtering on keystroke; at least one modal with form; stat cards with numbers + trend indicators (use text-primary / text-destructive + ArrowUp/ArrowDown, never literal emerald/red); ≥1 Recharts chart; 8–15 realistic records; empty state on no results; 4–6 sidebar nav items with lucide icons; active nav state; user avatar+name at sidebar bottom; responsive (sidebar hidden lg:flex, stats stack).', 'Include what this job needs: search, forms, empty states for no results, lucide icons, a clear active nav state. Add stats or charts only when they answer a real question.'],
  ['When output space is short, drop decoration (grain, shimmer, parallax) before you drop any item here.', 'Drag, action motion and the 3D view are features, not decoration. Never drop them to save space.'],
  ['the app starts EMPTY for the owner\'s real business (setup screen asks the shop or business name and whatever the job needs). Never show invented bills, sales, customers or totals as if they were real. Offer one clearly labelled "Load sample data (demo)" button that adds sample rows marked as demo, and a way to remove them. Show a short "Start in 3 steps" panel while there is no data.', 'with no database connected the app opens on a sample day, clearly marked as sample, with "Remove sample data" and "Load sample data" buttons. Sample records are never presented as real.'],
  ['empty first run with labelled demo data;', 'labelled sample day with a way to remove it;'],
  ['and load them only with the sample data button; the default state has no invented names.', 'and they disappear with "Remove sample data".'],
  ['US8 MOTION: transition only color, background, border, opacity and transform, and name them (transition-colors, transition-[transform,opacity]); never transition-all. No animate-pulse or animate-ping on things that are not live (loading skeletons may pulse), no hover:scale on cards, no bounce or overshoot, no parallax, no floating loops, no shimmer on headings. One easing curve everywhere: cubic-bezier(0.22, 1, 0.36, 1); hover and press 120-180ms, menus 160-220ms, entrances 300-500ms with a 40-60ms stagger of at most six items, rise 6-12px. At most one entrance on load. Never animate width, height, top, left or margins. Honour prefers-reduced-motion.', 'US8 MOTION: name what you transition, never transition-all. Animate transform and opacity. No decorative loops, floating, parallax on text or shimmer on headings. Springs for panels, drag and confirmations; honour prefers-reduced-motion.'],
  ['one easing curve.', 'consistent easing.'],
]

// Rules that differ between route paths: reworded when present, silent when not.
const OPTIONAL: [string, string][] = [
  ['3. PREFER FEWER, LARGER new files. Aim for 3-5 files for a fresh build, not 8-10. Put a module and its small subcomponents in ONE file unless it exceeds ~400 lines.', '3. One file per feature, each under about 300 lines.'],
  ['1. PREFER FEWER, LARGER FILES. Aim for 3-5 files total, not 8-10. Put a module and its small subcomponents in ONE file unless it exceeds ~400 lines.', '1. One file per feature, each under about 300 lines.'],
  ['2. ORDER MATTERS: emit leaf/child files FIRST', '2. Order: emit leaf/child files FIRST'],
  ['at the closing </file> tag of your last file', 'after your last file'],
  ['8. ALWAYS CONFIRM + GUIDE.', '8. (Not on a new build, which stays silent.) ALWAYS CONFIRM + GUIDE.'],
  [' Keyboard shortcuts are welcome where they help; they are not mandatory.', ''],
]

const ADDITIONS = `

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
THE FIRST SCREEN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
The owner judges this app in ten seconds, before typing anything.
- Open straight into the working app, already full: a believable day of this trade, with names, times, money and every status. Never open on a setup form, a sign-in wall or an empty state.
- The sample day is BUSY: on the signature view at least half of today is taken, spread before, at and after the current time, with every status visible. Generate it relative to today and now, and scroll the view to the current time on open.
- The signature view fills that first screen. No hero banner, welcome panel, three-step guide or large picture above it.
- Something on it is visibly live: the time now, what is happening, what is next.
- The most common action is obvious and takes two taps.
- Setup (business name, prices, hours) is asked for inside the app, when it matters.
- Use the currency, date format and words that fit the request. If nothing shows the country, keep the currency a setting.
- Do not invent business rules (deposits, holds, fees) the owner did not ask for. Offer them as settings that start off.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ALIVE, INTERACTIVE AND CURRENT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. ONE SIGNATURE MOMENT. Pick the screen this business looks at all day (a court grid, an order rail, a table floor, a week of chairs). Draw it the way the trade sees it, let people act on it directly, and give it one motion nothing else in the app has.
2. MOTION FOLLOWS THE ACTION (framer-motion). A new record travels into its place; a tapped card grows into its detail; filtering and status changes slide items to new positions; removed items leave with Undo; totals roll to their new value; finishing the main job gets one short confirmation that suits the trade. Interface motion ends within 400ms and never delays the next tap.
3. DIRECT MANIPULATION. Drag to move, reschedule or change stage (pointer events only: never the HTML draggable attribute, onDragStart or onDrop, which often fail on touch); drag an edge to change length; a clash shows while dragging, before the drop. Every drag also has a button that does the same.
4. CURRENT FEATURES. View Transitions between screens, native dialog, container queries, useDeferredValue for search. The app still works where a browser lacks one. This is React 19.
5. 3D, ONLY WHERE THERE IS SOMETHING REAL TO SEE (packages three and @react-three/fiber, no other 3D package). When the business has a physical place or object people pick from (courts, nets, tables, seats, rooms, bays), build one 3D view from the live records, in its own lazy-loaded file, tappable, with free, booked and selected states, and a flat view with the same actions as fallback. It is ON the first screen, beside or above the working view (above it on phones), never hidden behind a tab or toggle. It is recognisably this place: build the trade's real objects from simple shapes (stumps, mesh netting and a pitch; tables with chairs), with lights and shadows, not wireframe boxes. When there is nothing real to show, build none. The camera must frame the whole place at both 375px and desktop width.
6. LIMITS. Honour prefers-reduced-motion. No endless decorative loops. Smooth on an ordinary phone.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHARED DATA
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- All reads and writes go through src/lib/db.ts, async, with a way to subscribe to changes.
- Database connected: use it for everything with live updates; write no sample records to it; the staff screen needs sign-in and the customer page does not; a customer never sees other people's details.
- No database connected: save in this browser, say so plainly, and show no customer page or share link that cannot work.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DONE MEANS. A BUILD MISSING ANY OF THESE IS UNFINISHED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Decide these before writing, then build every one in this response.
1. The signature view starts within the top third of the screen on desktop and phone. At most one slim line of notices above it, never stacked summary boxes.
2. A real place or object to pick from: the 3D view, visible on open without pressing anything. None: no 3D.
3. Anything moved, rescheduled or staged: drag works with a finger and a mouse (onPointerDown, onPointerMove, onPointerUp), with a button that does the same.
4. A busy sample day on first open (only while no database is connected).
5. MONEY IS HISTORY. What was paid is its own stored number and changes only when someone records a payment or refund. Moving or repricing a record changes the total and shows the difference as due.
6. At 375px wide nothing scrolls the page sideways. Grid and flex children that hold wide content get min-w-0; wide grids scroll inside their own box. Button labels never wrap (whitespace-nowrap, short labels). The phone header holds the title and one main button; other actions go below it or become icons, and no action shows twice on one screen.
7. Nothing is drawn across text or amounts: handles and grips sit clear of the content. Fixed bars never cover content or buttons.
8. Every button does something, and every import and name used exists.
Go through 1 to 8 against your files before finishing, and fix what is missing.
`

// The rewording alone, for the fallback path that swaps the output rule out by its exact text.
export const rewordRules = (text: string): string => OPTIONAL.reduce((t, [from, to]) => t.split(from).join(to), text)

export function cleanWebAppPrompt(prompt: string): { text: string; missed: string[] } {
  let text = prompt.replace(/\r\n/g, '\n')
  const missed: string[] = []
  for (const [from, to, put] of CUTS) {
    const a = text.indexOf(from)
    const b = a < 0 ? -1 : text.indexOf(to, a + from.length)
    if (b < 0) { missed.push(from.trim()); continue }
    text = text.slice(0, a) + put + text.slice(b)
  }
  for (const [from, to] of REWORDS) {
    if (!text.includes(from)) { missed.push(from.slice(0, 60)); continue }
    text = text.replace(from, () => to)
  }
  return { text: rewordRules(text) + ADDITIONS, missed }
}

// A design direction was written for marketing pages: its layout, hero picture and motion lines fight a working screen.
// For a web app it keeps its colours, type and surfaces.
export function cleanDirection(brief: string): string {
  return brief
    .replace(/\n(Feel references|COMPOSITION:|HERO MEDIUM:|MOTION:|IMAGES:|NOT FOR:|WATCH OUT:)[^\n]*/g, '')
    .replace(/\nSIGNATURE MOVES[^\n]*(\n- [^\n]*)*/g, '')
    .replace(/\n- (The hero headline|Do NOT wrap every section|MISSING FACTS)[^\n]*/g, '')
    + '\nThis direction sets colour, type and surfaces only. The layout is the working app itself.\n'
}
