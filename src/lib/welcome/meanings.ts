// What the buttons people can press actually do, keyed by the words on them (or their spoken-reader name).
import { EDITOR_SHELL_STRINGS } from '@/lib/i18n/dict/editor-shell'

const OWN: Record<string, string> = {
  'start building': 'Starts a new project from what you wrote.',
  'web app': 'Make an app that runs in a browser.', 'web apps': 'Make an app that runs in a browser.',
  website: 'Make a website, such as for a shop or a portfolio.', websites: 'Make a website, such as for a shop or a portfolio.',
  mobile: 'Make an app for phones.', saas: 'Make a product people sign in to and pay for.',
  workflow: 'Make steps that run on their own.', agent: 'Make a helper that does tasks for you.',
  'domains & email': 'Get your own web address and email.', clients: 'Your desk for work you do for other people.',
  preview: 'Your app, running. Use it as a visitor would.', 'project files': 'The files that make up your project.',
  'assistant and tools': 'The chat and the tools around your project.', 'message wyberai': 'Type what you want changed, then send.',
  'run checks': 'Looks for problems in your app and lists them.', 'jump to latest message': 'Goes to the newest message.',
  'rate this response': 'Tell us whether that answer helped.', 'hide suggestions': 'Hides the suggested next steps.',
  'maybe later': 'Closes this without doing anything.', 'not now': 'Closes this without doing anything.', dismiss: 'Closes this message.',
  retry: 'Tries again.', 'retry build': 'Builds it again.', edit: 'Change it before it is sent or saved.',
  'desktop view': 'Shows the preview as on a computer.', 'mobile / game view': 'Shows the preview as on a phone.',
  'team & collaborators': 'Invite people to work on this project with you.', view: 'Choose how much detail the editor shows.',
  publish: 'Puts your app online and gives you a link.', share: 'Gives a link you can send to someone.',
  download: 'Saves your project to your computer.', settings: 'Your account, view, language and help.',
  credits: 'What you have left, and how to get more.', memory: 'What is remembered about you and this project. Correct or delete it here.',
  'what wyberai remembers': 'A short summary of this project, which you can correct.',
  'social media': 'Suggests posts for you to approve and post yourself.', 'sign out': 'Signs you out on this device.',
  'developer mode': 'Shows code, databases and connected services. Turning it off changes nothing in your projects.',
  home: 'Your projects and the box for starting a new one.', 'mobile apps': 'Make an app for phones.', wyberai: 'Back to your dashboard.', wyber: 'Back to your dashboard.',
  'switch to dark mode': 'Changes the colours to dark.', 'switch to light mode': 'Changes the colours to light.',
  'share wyberai': 'Gives you a link to invite people. You get credits when they sign up.', 'go annual · save 20%': 'Shows the yearly plan and its price.',
  'describe the app you want to build...': 'Write what you want to make, in plain words.', 'speak your idea': 'Say your idea instead of typing it.',
  import: 'Bring in a project you already have.', '+ new project': 'Starts an empty project.', 'chat with wyberai': 'Ask for help or report a problem.',
  'ask wyberman for help': 'Ask the helper about anything on this screen.', 'version history': 'Go back to an earlier version.',
  'export as zip': 'Saves your project to your computer as one file.', live: 'Your published app. Publish changes from here.',
  'tablet view': 'Shows the preview as on a tablet.', 'iphone 17 pro max': 'Chooses which phone the preview looks like.',
  '↓ download project document': 'Saves a written description of your project.', '↓ download as next.js (typescript)': 'Saves the project for a developer, as Next.js.',
  '↓ download as one html file': 'Saves the app as a single page file.', '↓ download as a vue project': 'Saves the project for a developer, as Vue.',
  'project guide': 'How your project is put together.', 'outside tools (mcp)': 'Connect other tools that can add information to your project.',
  add: 'Saves what you typed in the box beside it.', 'forget all about me': 'Deletes everything remembered about you, after asking.',
}

// Names that carry a project, a count or a remembered sentence.
const STARTS: [string, string][] = [
  ['notifications', 'News about your builds and account.'], ['delete ', 'Deletes this project, after asking.'], ['duplicate ', 'Makes a copy of this project.'],
  ['remembered: ', 'Something remembered. Change the words to correct it.'], ['forget: ', 'Deletes this one remembered fact.'],
]

/** The right-hand panels already have a name and a sentence, in the app's own languages. */
export function meaningFor(label: string, lang: string): string {
  const key = label.replace(/\s+/g, ' ').trim().toLowerCase()
  if (!key) return ''
  const all = EDITOR_SHELL_STRINGS as unknown as Record<string, Record<string, string>>
  const dict = all[lang] ?? all.en
  for (const source of [dict, all.en]) {
    const name = Object.keys(source).find(k => /^rpTab.*Label$/.test(k) && source[k].toLowerCase() === key)
    if (name) return dict[name.replace(/Label$/, 'Desc')] ?? all.en[name.replace(/Label$/, 'Desc')] ?? ''
  }
  return OWN[key] ?? STARTS.find(([start]) => key.startsWith(start))?.[1] ?? ''
}
