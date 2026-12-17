// A web version of a phone app, hosted by us. Phone apps are built with Expo for the app stores, so until now they were only previewed inside the
// editor or in Expo Go. The editor already turns the app into a runnable web page (react-native-web); this publishes that same page at the app's
// own address, as an installable web app. It is the app as it runs in a browser: features that only exist on a phone (the camera, push
// notifications) do nothing there. The store version is still built with Expo.
//
// MOBILE_WEB_PUBLISH=on (default off).

import { NextRequest } from 'next/server'
import { buildPreviewHtml } from './rnw-preview/shell'

export const mobileWebPublishEnabled = (): boolean => process.env.MOBILE_WEB_PUBLISH === 'on'

type FileVal = string | { content?: string } | null | undefined
const text = (v: FileVal): string => (typeof v === 'string' ? v : (v?.content ?? ''))

export const MOBILE_WEB_OFF = 'A phone app is published to the app stores through Expo. A hosted web version is not switched on yet.'

export async function mobileWebPage(
  files: Record<string, FileVal>,
  name: string,
  bundle: (req: NextRequest) => Promise<Response>,
): Promise<{ ok: true; html: string } | { ok: false; error: string }> {
  const flat: Record<string, string> = {}
  for (const [p, v] of Object.entries(files)) { const c = text(v); if (c) flat[p] = c }
  if (!Object.keys(flat).length) return { ok: false, error: 'There is no app to publish yet.' }
  let j: { js?: string; error?: string } = {}
  try {
    const res = await bundle(new NextRequest('http://internal.invalid/api/rn-web-bundle', { method: 'POST', body: JSON.stringify({ files: flat }) }))
    j = await res.json().catch(() => ({}))
  } catch { return { ok: false, error: 'The web version could not be built. Please try again.' } }
  if (!j.js) return { ok: false, error: `The web version could not be built${j.error ? `: ${String(j.error).slice(0, 160)}` : ''}.` }
  // Full screen on a phone or a computer: no phone-shaped safe areas, and the app's own name on the tab.
  const safe = String(name || 'App').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
  const html = buildPreviewHtml(j.js, { platform: 'android', insets: { top: 0, bottom: 0 } }).replace(/<title>[^<]*<\/title>/i, `<title>${safe}</title>`)
  return { ok: true, html }
}
