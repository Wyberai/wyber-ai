/**
 * Copy for /blog/vibe-coding-handover-checklist, kept as plain data so a test can run the slop check over every sentence.
 * Every statement about WyberAi is one the product backs: the file names are the real project files
 * (src/lib/project-files/build.ts), the checks are the ones in the editor, and the limits are the ones on /docs/developers.
 */

export interface HandoverItem { title: string; why: string; wyber: string; files: string }

export const INTRO = [
  'Vibe coding gets an app on screen fast. The trouble starts when someone else has to take it over, whether that is a developer you hired, a teammate, or an AI coding tool in a new session.',
  'The first questions are always the same. Where is the plan? Why was it built this way? What must not change? What is still missing? If your project cannot answer them, the next person starts by guessing, and the guesses become bugs.',
  'This is a checklist of ten things to get from your AI builder before you hand a vibe-coded project over. It works with any tool. The last section shows how WyberAi produces each one.',
]

export const SNAPSHOT = [
  'Most builders will give you the code in some form. An export is a snapshot of the files. It does not say why a choice was made, which parts are fragile, or what the person who prompted it meant to do next.',
  'A handover carries that reasoning along with the files. It is the difference between receiving a house and receiving a house with the plans, the wiring diagram and a list of what is still unfinished.',
]

export const ITEMS: HandoverItem[] = [
  { title: 'The plan: what the app must do', why: 'Write down the purpose and the rules the app has to follow, in plain words, with the checks that say when a feature counts as done. Without it, every later change is argued from memory.', wyber: 'PRD.md holds the plan and ACCEPTANCE_CRITERIA.md holds the checks, written from your requests.', files: 'PRD, ACCEPTANCE_CRITERIA' },
  { title: 'The flows: who does what, in what order', why: 'List each person who uses the app and the steps they take. A new developer can read flows in ten minutes. Reading the code to work them out takes an afternoon.', wyber: 'USER_FLOWS.md and FLOW.md.', files: 'USER_FLOWS, FLOW' },
  { title: 'The decisions, and the reason for each', why: 'A decision log stops the next person undoing something that was done on purpose. Even one line per decision is enough: what was chosen, what was rejected, and why.', wyber: 'DECISIONS.md, recorded as the project was built.', files: 'DECISIONS' },
  { title: 'The constraints: what must not change', why: 'Name the parts that are fragile or protected, such as a payment flow, a database shape or a legal page. This is the single most useful file for an AI coding tool, because it is the thing a tool cannot work out from code alone.', wyber: 'CONSTRAINTS.md.', files: 'CONSTRAINTS' },
  { title: 'How to run it', why: 'Install steps, the command to start it, and a list of the environment variables it needs, with the values left out. If the next person cannot run it in a few minutes, they will not trust anything else you gave them.', wyber: 'README.md and .env.example. The standard commands are npm install, npm run dev and npm run build.', files: 'README, .env.example' },
  { title: 'Architecture and stack', why: 'One page that says how the project is put together, what it is built with and which packages it depends on. Keep it honest: it should describe what is in the code, not what you hoped to build.', wyber: 'ARCHITECTURE.md, TECH_STACK.md and DEPENDENCIES.md, read from the code. They show what is in the code, not that it works.', files: 'ARCHITECTURE, TECH_STACK, DEPENDENCIES' },
  { title: 'The data and the APIs', why: 'The tables and fields the app stores, and the endpoints it exposes. AI-built apps often change these between prompts, so a written copy is the only way to notice that something moved.', wyber: 'DATABASE_SCHEMA.md and API_DOCUMENTATION.md.', files: 'DATABASE_SCHEMA, API_DOCUMENTATION' },
  { title: 'What is left', why: 'Known bugs, the roadmap, and the things only the owner can do before launch, such as testing every form and clicking every link. A handover that hides the unfinished parts is worse than none.', wyber: 'BUGS.md, ROADMAP.md and LAUNCH_CHECKLIST.md. The checklist counts what was checked, what had problems, and what is yours to do.', files: 'BUGS, ROADMAP, LAUNCH_CHECKLIST' },
  { title: 'Security: secrets, sign-in and data access', why: 'Rotate every secret before the project changes hands, confirm no keys are committed, turn on two-factor sign-in on the code host, and check that one user cannot read another user\'s data. A checklist like this is a floor, not an audit, so have an experienced developer review it.', wyber: 'SECURITY.md, a 16-point check on your actual code (hardcoded secrets, XSS, SQL injection, CORS, rate limits, admin-route sign-in and more) and a dependency check. It reads code only and is not a security certificate.', files: 'SECURITY' },
  { title: 'Instructions for AI coding tools, and a way back', why: 'Give any AI tool a short file that says what to read first and what to leave alone. Keep a rollback note so a bad session can be undone. Without both, a new tool will rewrite things it does not understand.', wyber: 'AGENTS.md tells any AI coding tool to read the constraints, decisions and handover first, then to run npm install and npm run dev. ROLLBACK.md and the version history cover the way back.', files: 'AGENTS, ROLLBACK' },
]

export const WYBER = [
  'WyberAi writes these files for you. Every first build of a website, web app, SaaS product or mobile app arrives with a full set of project files, a build score, a launch checklist, security notes and drafts of a privacy policy and terms. The files are written from what was recorded as the project was built, and nothing is filled in afterwards.',
  'Developer mode, one switch in Settings, adds the parts a developer takes away. A code view and a Technology card show what the project is built with. You can download it as a ZIP, as a Next.js project or as one HTML file. Two-way GitHub pushes to your own private repository with the project files included, shows a diff when you bring changes back, and supports branches.',
  'You can also save your own AI key and pick the model, and app and website builds then cost no credits. Claude is the model we have fully tested. Other providers are in early support.',
]

export const LIMITS = [
  'A standard build has no server code of its own and keeps its data in the browser until you connect Supabase or WyberCloud.',
  'No automated tests or CI are set up, and the editor has no terminal. Download the project or push it to GitHub to run your own.',
  'The checks read the code only. They do not run the app, they do not test sign-in strength, and they cannot tell whether one customer can see another customer\'s data.',
  'It builds with React and Vite for the web and React Native with Expo for phones. It can also download a website as a WordPress theme or a Vue project, and a phone app built from its templates as a Flutter project. It does not produce plain HTML projects or native Swift and Kotlin.',
]

export const FAQS: { q: string; a: string }[] = [
  { q: 'What is a vibe coding handover?', a: 'It is the set of documents and access that lets another developer or an AI coding tool take over a vibe-coded project. It covers the plan, the flows, the decisions, the constraints, how to run it, how it is built, the data, what is left, and what to check for security.' },
  { q: 'Can I export a vibe-coded app?', a: 'Most builders offer some form of export. In WyberAi, Developer mode lets you download a project as a ZIP, a Next.js project or one HTML file, and push it to your own private GitHub repository with the project files included.' },
  { q: 'Is a security check enough before I hand a project over?', a: 'No. A check that reads code is a floor, not an audit. WyberAi\'s 16-point check and dependency check tell you what was looked at and what is yours to do. Have an experienced developer review the project, as the Cloud Security Alliance\'s secure vibe coding guide recommends.' },
  { q: 'What is an AGENTS file for?', a: 'It is a short Markdown file that tells an AI coding tool what to read first and what to leave alone. WyberAi writes one into every first build, and it points the tool at the constraints, decisions and handover before it changes anything.' },
  { q: 'What does it cost to try?', a: 'New accounts start with 30 free credits and no card. The cost of a first build is quoted before it starts.' },
]
