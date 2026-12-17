// Is the live site working? Run after every release (see .github/workflows/live-check.yml) or by hand:
//   node scripts/live-check.mjs [https://wyberai.com]
// It signs in to nothing, changes nothing and spends no AI credits. It fails loudly: any wrong answer ends with exit 1.

const BASE = (process.argv[2] || process.env.LIVE_URL || 'https://wyberai.com').replace(/\/+$/, '')
const wait = ms => new Promise(r => setTimeout(r, ms))

/** A page that must load and still say what it is. */
const PAGES = [
  ['/', 'WyberAi'], ['/login', 'WyberAi'], ['/pricing', 'credits'], ['/privacy', 'Privacy'], ['/terms', 'Terms'],
  ['/docs/developers', 'Developer mode'], ['/docs/integrations/claude-mcp', 'claude mcp add'],
]
/** Doors that must stay shut to someone who is not signed in. */
const LOCKED = [
  ['POST', '/api/export'], ['POST', '/api/github'], ['POST', '/api/deploy'], ['POST', '/api/publish'], ['POST', '/api/assist'],
  ['POST', '/api/projects/import-wordpress'], ['GET', '/api/test-link?projectId=x'], ['GET', '/api/snapshots?project_id=x'],
]
/** Files that must never be served. */
const HIDDEN = ['/.env', '/.env.local', '/.git/config']
const HEADERS = ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'content-security-policy']

async function ask(path, options = {}) {
  // One more try: a single slow start or dropped connection is not an outage.
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(BASE + path, { redirect: 'follow', signal: AbortSignal.timeout(30_000), ...options })
      if (res.status >= 500 && attempt < 3) { await wait(5_000); continue }
      return { status: res.status, headers: res.headers, text: await res.text() }
    } catch (e) {
      if (attempt >= 3) return { status: 0, headers: new Headers(), text: String(e) }
      await wait(5_000)
    }
  }
}

const failures = []
const check = (name, ok, seen) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (${seen})`}`); if (!ok) failures.push(name) }

for (const [path, words] of PAGES) {
  const r = await ask(path)
  check(`page ${path}`, r.status === 200 && r.text.toLowerCase().includes(words.toLowerCase()), r.status === 200 ? `"${words}" is missing` : r.status)
}
const home = await ask('/')
for (const name of HEADERS) check(`header ${name}`, home.headers.has(name), 'not sent')
const scripts = [...new Set(home.text.match(/\/_next\/static\/[^"' \\]+\.js/g) ?? [])].slice(0, 6)
check('the home page names its scripts', scripts.length > 0, 'none found')
for (const path of scripts) { const r = await ask(path); check(`script ${path.split('/').pop()}`, r.status === 200, r.status) }
for (const [method, path] of LOCKED) {
  const r = await ask(path, method === 'POST' ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'x', projectId: 'x' }) } : { method })
  check(`locked ${method} ${path.split('?')[0]}`, r.status === 401 || r.status === 403, r.status)
}
for (const path of HIDDEN) { const r = await ask(path); check(`hidden ${path}`, r.status === 404 || r.status === 403, r.status) }

console.log(failures.length ? `\n${failures.length} problem(s) on ${BASE}` : `\nAll good on ${BASE}`)
process.exit(failures.length ? 1 : 0)
