// The small file that starts a web app in the server bundler (editor preview, one-file download, own hosting, the pre-publish check).
// It must wrap the app in the same added screens as the app's own start file does, or sign-in, booking and team pages silently go missing there.

import { appExportOf } from './app-entry'

/** Innermost first: sign-in guards the app itself; the booking and team pages sit outside it and keep their own sign-in. */
const GATES = ['wyber-login/LoginGate', 'wyber-booking/BookingGate', 'wyber-team/TeamGate'] as const

/** Paths in `files` start with a slash, as the bundler uses them. */
export function bootSource(files: Record<string, string>, appEntry: string): string {
  const kind = appExportOf(files[appEntry] ?? '')
  // A start file that draws the screen itself only needs to be run.
  if (kind === 'self') return `import '${appEntry}'\n`
  const present = GATES.filter(gate => files[`/src/${gate}.tsx`] !== undefined)
  const element = present.reduce((inner, _gate, i) => `createElement(Gate${i}, null, ${inner})`, 'createElement(App)')
  // Gates are imported before the app: sign-in has to be listening when the app's code first saves something.
  return [
    "import { createElement } from 'react'",
    "import { createRoot } from 'react-dom/client'",
    ...present.map((gate, i) => `import Gate${i} from '/src/${gate}'`),
    kind === 'named' ? `import { App } from '${appEntry}'` : `import App from '${appEntry}'`,
    "const el = document.getElementById('root')",
    `if (el) createRoot(el).render(${element})`,
    '',
  ].join('\n')
}
