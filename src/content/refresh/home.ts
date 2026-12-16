/**
 * Words and data for the refreshed home page (/refresh). Edit this file for a copy update: no component needs to change.
 * Anything claiming a fact about the product must be true (credits, connector count, what a build does).
 */

/** Chapters of the "Anatomy of a build" scroll journey. a and b are the slice of the pinned scroll (0 to 1) each one owns. */
export type JourneyChapter = { a: number; b: number; k: string; h: string; p: string }
export const JOURNEY_CHAPTERS: JourneyChapter[] = [
  { a: 0, b: 0.13, k: '01  A real app', h: 'Already running, not a mockup.', p: 'What you build runs on a live address with a real database and real sign-in. This freelancer money tracker was made on WyberAi and is running right here.' },
  { a: 0.12, b: 0.3, k: '02  Four layers', h: 'Screens, logic, data and access, all written for you.', p: 'You describe it once. WyberAi writes every layer and keeps them in agreement, so a screen never asks for a column that does not exist.' },
  { a: 0.28, b: 0.5, k: '03  One tap, all the way down', h: 'Follow a click through the whole stack.', p: 'Mark an invoice paid and follow the request from the screen, through the logic, past the access rules, into the table and back, checked at every step.' },
  { a: 0.5, b: 0.67, k: '04  Self-repair', h: 'When a build breaks, it fixes itself.', p: 'A wrong column name stops a build. WyberAi reads the error, fixes the line and runs it again, usually before you ever see it.' },
  { a: 0.66, b: 0.84, k: '05  Security and SEO', h: 'Two buttons that check and fix.', p: 'Security probes your live app the way an attacker would and fixes what it finds. SEO writes the titles, descriptions and sitemap, then reads your Search Console report and says what to do next.' },
  { a: 0.83, b: 1, k: '06  Yours', h: 'And it is yours to keep.', p: 'Push the code to your own GitHub, put it on your own domain, take it anywhere. The layers fold back into one app you own.' },
]

/** The real builds on the device wall. poster is a picture of the build shown behind (and before) the live frame. */
export type WallItem = { id: string; poster: string; name: string; kind: string; line: string; src: string; live: string; host: string; phone?: boolean }

export const WALL_ITEMS: WallItem[] = [
  { id: 'mcburgers', poster: '/signal/posters/mcburgers.jpg', name: 'McBurgers', kind: 'Website', line: 'A burger shop with a menu, a cart and a test checkout.', src: '/signal/live/mcburgers.html', host: 'wyberai.com/app/mcburgers', live: 'https://wyberai.com/app/mcburgers' },
  { id: 'marrow', poster: '/signal/posters/marrow.jpg', name: 'Marrow', kind: 'Website', line: 'A made-to-order furniture studio, with a catalogue and an enquiry form.', src: '/signal/live/marrow.html', host: 'wyberai.com/app/marrow-furniture-studio', live: 'https://wyberai.com/app/marrow-furniture-studio' },
  { id: 'dispatch', poster: '/signal/posters/dispatch.jpg', name: 'Dispatch Desk', kind: 'SaaS', line: 'A dispatch board for local courier companies, ready to sell by subscription.', src: '/signal/live/dispatch.html', host: 'wyberai.com/app/dispatch-desk', live: 'https://wyberai.com/app/dispatch-desk' },
  { id: 'tally', poster: '/signal/posters/tally.jpg', name: 'Tally Desk', kind: 'Web app', line: 'A money cockpit for freelancers: what is owed, what is coming, what to set aside.', src: '/signal/live/tally.html', host: 'wyberai.com/app/freelancer-cash-cockpit', live: 'https://wyberai.com/app/freelancer-cash-cockpit' },
]

/** The scrolling strip under the hero. */
export const TICKER: string[] = ['Cost shown before every build', 'Errors repaired as it builds', 'Security and SEO buttons inside the editor', 'Code is yours, push to GitHub', '68 connectors', 'Web, mobile, websites, SaaS', '30 free credits']

/** Questions and answers. The first one opens by default. */
export const FAQ: [question: string, answer: string][] = [
  ['What is WyberAi?', 'WyberAi is an AI platform that turns plain-English prompts into production-ready web and mobile apps. Describe what you want and it generates fresh React code, provisions a database, and deploys to a live URL, in minutes, with no engineers needed.'],
  ['Can WyberAi build mobile apps?', 'Yes. Mobile apps are real React Native projects built with Expo. You preview on your own phone by scanning a code, and export a project that is ready to publish.'],
  ['Do I need to know how to code?', 'No. You describe what you want in plain English. If you do code, the project is yours: push it to your own GitHub repository and take it anywhere.'],
  ['How is it different from template builders?', 'Every project is written from your description, not picked off a shelf. Errors are repaired as it builds, and the cost is shown before every build.'],
  ['Who makes WyberAi?', 'WyberAi is a product of SignalPulse Technologies, a software company building AI-powered tools for founders, marketers, and developers.'],
]

/** The words around the hero prompt. */
export const HERO = {
  lede: 'Plain English in, a working app out. The cost is shown before every build, errors are repaired as it goes, and the database is security-checked when you publish.',
  fine: '30 free credits. No card needed to start.',
  label: 'Your idea',
  placeholder: 'Describe the app you need, in plain English…',
}

/** The device wall. */
export const WALL_COPY = {
  eyebrow: 'Built on WyberAi',
  h: 'Real apps, running live.',
  note: 'Each one was made on WyberAi and is open right now, inside this page. Use Open live to see it on its own address.',
}

/** The closing call to action in the footer. */
export const CTA = { h: 'Describe your first app.', btn: 'Start free', fine: '30 free credits. No card needed.' }
