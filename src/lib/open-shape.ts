// An "open shape" app: one whose main screen is not lists of records (a calculator, a game, a player, a chat, a chart view).
// The record-app templates refuse such a brief (app-spec/choose.ts), and it must then not be pushed back into a record app by
// the launch-ready contract, which asks for sidebar and tabs, CSV import, print, change history and sample records, nor by
// the checker that sends those back as "missing". The project remembers its shape in a marker file, so later edits and
// checks follow the same rules.

export type AppShape = 'open'

export const openShapeFile = (projectType?: string | null): string => (projectType === 'mobile' ? 'app-shape.json' : 'src/app-shape.json')

export const openShapeMarker = (): string =>
  JSON.stringify({ shape: 'open', note: 'The main screen of this app is not lists of records, so the record-app checks do not apply.' }, null, 2) + '\n'

export function isOpenShape(files: Record<string, unknown> | null | undefined): boolean {
  return !!files && ('src/app-shape.json' in files || 'app-shape.json' in files)
}

export const OPEN_WEBAPP_CONTRACT = `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BUILD THE THING ASKED FOR — WEB APP (OVERRIDES EARLIER RULES WHERE THEY CONFLICT)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
This app is not a record-keeping tool. Do not turn it into a business dashboard with a sidebar and lists.

O1 THE PRODUCT IS THE FIRST SCREEN: the calculator, board, game, player, feed, timer, chart or canvas the brief describes fills the first screen and works completely. Before writing code, name in one [progress:] line the one interaction this app is for, then design the whole layout around it.

O2 ITS OWN LAYOUT: choose the structure, density, navigation and motion that this particular job needs. Add a sidebar, tab bar, table, setup screen, search and filters, CSV import or export, print view, change history, dashboard cards or a sample-data button ONLY when the brief asks for it or the job cannot be done without it. Never add them to make the app look bigger.

O3 REAL BEHAVIOUR: every control does something real. Compute results from the user's input, keep game and timer state correct, and handle empty, invalid and edge input in plain words. Starting content the product needs to work (questions, cards, levels, menu items) is allowed and must be clearly editable or labelled as an example.

O4 SAVING: if the app saves anything, do it through one small module over localStorage (try/catch, schema version), say "Saved in this browser only" where it matters, and give a way to clear it. Never claim sync, cloud, accounts or encryption you did not build.

O5 USABILITY AND ACCESS: visible labels on inputs, aria-labels on icon buttons, a visible focus ring, keyboard use for the main interaction, touch targets at least 44px, respect prefers-reduced-motion, readable contrast, no horizontal scroll at 375, 768 and 1280 pixels.

O6 TRUTH: no invented statistics, testimonials, user counts or logos. If the brief needs a server (sign-in, data shared between people, payments, live feeds, messages between users), build what works on one device, say plainly on screen and in your summary what is not built, and never fake it.

O7 METADATA AND EDITS: set a real document title and description. When changing an existing app, change only what was asked and keep the rest working.

O8 THE LAST INSTRUCTION COUNTS: if the brief asks for a closing statement, write exactly that in the "Built:" summary.

WORKED-OUT AMOUNTS: if people are charged for what they take or use (meals, litres, jars, classes, hours), keep each person’s price, record what they took, and work every bill out from those records with one button. Never ask the owner to type a total the app can calculate, and never bill the same person twice for one period.
`

export const OPEN_MOBILE_CONTRACT = `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BUILD THE THING ASKED FOR — MOBILE APP (OVERRIDES EARLIER RULES WHERE THEY CONFLICT)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
This app is not a record-keeping tool. Do not turn it into tabs of lists and forms.

P1 THE PRODUCT IS THE FIRST SCREEN: the thing the brief describes (calculator, board, game, player, feed, timer, lesson, chart) fills the first screen and works completely. Before writing code, name in one [progress:] line the one interaction this app is for, then design around it.

P2 ITS OWN NAVIGATION: choose it for the job. One full screen, a stack, or a few tabs. This overrides the rule that every app with several sections needs bottom tabs. Add tabs, lists, search, sample data, export or a dashboard ONLY when the brief asks or the job needs it. Keep a NavigationContainer when there is more than one screen. Use only @react-navigation, never expo-router.

P3 REAL BEHAVIOUR: every control does something real; results are computed from real input and state. No invented AI insights, streaks, ratings or user counts. Starting content the product needs to work (questions, cards, levels) is allowed and labelled as an example where it could be mistaken for the user's own.

P4 SAVING AND PERMISSIONS: if the app saves anything, use one lib/db.ts over AsyncStorage and say "Saved on this phone only", with a way to clear it. Ask for a permission only when the feature needs it and handle "denied".

P5 ACCESS: every Pressable has accessibilityRole and accessibilityLabel, touch targets at least 44x44, safe-area insets on every screen, text containers without fixed heights.

P6 TRUTH AND STORE: if the brief needs a server (sign-in, shared data, payments, push messages), build what works on one phone and say plainly what is not built. Write app.json with name, slug and primary color.

WORKED-OUT AMOUNTS: if people are charged for what they take or use (meals, litres, jars, classes, hours), keep each person’s price, record what they took, and work every bill out from those records with one button. Never ask the owner to type a total the app can calculate, and never bill the same person twice for one period.
`

/** Swaps the record-app contract for the open one in an already assembled system prompt. A prompt without a contract is returned as it is. */
export function toOpenShapePrompt(systemPrompt: string, contracts: { web: string; mobile: string }): string {
  return systemPrompt.replace(contracts.web, () => OPEN_WEBAPP_CONTRACT).replace(contracts.mobile, () => OPEN_MOBILE_CONTRACT)
}
