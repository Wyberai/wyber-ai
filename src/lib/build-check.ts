// The automatic check after a build: bundle the files the same way the preview does, then open the result in a real browser at phone and desktop
// width (the same engine as the "Run it in a real browser" action). Off unless NEXT_PUBLIC_AUTO_CHECK=on, because each run uses a server browser.
// Free to the person, so it is limited per account.
import { browserRun, type Browse } from './dev-actions/browser-run'

export const autoCheckEnabled = () => process.env.NEXT_PUBLIC_AUTO_CHECK === 'on'
export const MAX_CHECK_BYTES = 3_000_000

export interface CheckReport { ok: boolean; problems: { title: string; detail: string }[] }
export type Bundle = (files: Record<string, string>) => Promise<{ html?: string; error?: string }>

export async function checkBuild(files: Record<string, string>, bundle: Bundle, browse: Browse): Promise<CheckReport> {
  const built = await bundle(files)
  if (!built.html) return { ok: false, problems: [{ title: 'The app does not build', detail: String(built.error ?? 'The code could not be compiled.').slice(0, 400) }] }
  const r = await browserRun({ name: 'check', files: {}, publishedUrl: null, publishedHtml: built.html }, browse)
  const problems = r.findings.map(f => ({ title: f.title, detail: f.detail }))
  return { ok: problems.length === 0, problems }
}

/** What is sent to the chat when the person asks for the problems to be fixed. */
export const fixPrompt = (problems: CheckReport['problems']): string =>
  'A test browser ran the app after the last change and found these problems. Fix them without changing anything else:\n'
  + problems.map(p => `- ${p.title}: ${p.detail}`).join('\n')
