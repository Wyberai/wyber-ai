// Turns the editor's preview page into one file a person can keep: open it by double-clicking, put it on any web host, or email it.
// The preview page is already a complete app in one document (the app's code, its styles, and an import list that loads React and the
// other packages from a public CDN), so this only takes out what is for the editor: the helper that talks to the editor window.

import { WYBER_BRIDGE_SCRIPT } from './wyber-preview/bridge'

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function toStandaloneHtml(html: string, name: string): string {
  let out = html.split(WYBER_BRIDGE_SCRIPT).join('')
  out = out.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(name || 'My app')}</title>`)
  const note = '<!-- Built with WyberAi. This single file loads React, Tailwind and any other packages from a public CDN (esm.sh and cdn.tailwindcss.com), so it needs an internet connection to open. -->\n'
  return out.replace(/<!DOCTYPE html>/i, m => `${m}\n${note}`)
}

export const standaloneFileName = (name: string | null | undefined): string => `${String(name ?? 'app').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'app'}.html`
