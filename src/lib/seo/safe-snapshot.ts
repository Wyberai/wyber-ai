// The text copy of a published page is put into OUR page (inside <noscript>), so it is checked here, on the server, before every use. The copy is made
// inside a headless browser that is also running the published app's own code, and that code could tamper with how the copy is written. Only the exact
// tag forms the copy is meant to contain are accepted; anything else and the copy is left out. A missing copy costs a little search text; a bad one
// could run a script on wyberai.com.

const PLAIN = '(?:h[1-6]|p|ul|ol|li|strong|em|b|i|table|thead|tbody|tr|th|td|blockquote|address|section|article|header|footer|nav|main|figure|figcaption|dl|dt|dd)'
const ALLOWED = new RegExp(`^(?:</?${PLAIN}>|</a>|<br>|<a href="(?:https?:|mailto:|tel:|#)[^"<>]*">|<img alt="[^"<>]*"(?: src="https?:[^"<>]*")?>)$`, 'i')

export function safeSnapshot(snapshot: string | null | undefined): string | null {
  if (!snapshot) return null
  // A copy cut to its size limit can end in half a tag.
  const s = snapshot.replace(/<[^<>]*$/, '')
  for (let at = s.indexOf('<'); at !== -1; at = s.indexOf('<', at + 1)) {
    const end = s.indexOf('>', at)
    if (end === -1 || !ALLOWED.test(s.slice(at, end + 1))) return null
  }
  return s || null
}
