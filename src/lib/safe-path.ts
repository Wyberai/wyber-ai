// A return address taken from the address bar or a request body may only lead somewhere on our own site. Checking for a
// leading "/" is not enough: "@host" and ".host" change the host when appended to our origin, and browsers read "\" as
// "/" and drop tabs and newlines, so "/\host" and "/<tab>/host" both leave the site.

const BASE = 'https://internal.invalid'

export function safeReturnPath(value: unknown, fallback = '/dashboard'): string {
  if (typeof value !== 'string' || !value.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(value)) return fallback
  let url: URL
  try { url = new URL(value, BASE) } catch { return fallback }
  const path = url.pathname + url.search + url.hash
  // The result is checked too: "/..//host" starts safely and tidies up into "//host".
  return url.origin === BASE && !path.startsWith('//') ? path : fallback
}
