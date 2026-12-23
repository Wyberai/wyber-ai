// Nightfeed: the 3 a.m. log, one thumb. Feeds with a running timer, side or
// bottle, nappies and sleep, when the next feed is likely, and the same log for
// everyone looking after the baby.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, kind TEXT NOT NULL, detail TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER, ml INTEGER, note TEXT NOT NULL DEFAULT '', who TEXT NOT NULL);
`
const KINDS = { feed: ['left', 'right', 'bottle'], nappy: ['wet', 'dirty', 'both'], sleep: ['nap', 'night'] }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'nightfeed', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3270), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { baby: 'Baby', gap: '180' }) })
  const { route, all, get, run, tx, now } = app
  const { setting } = common(app, { editable: ['baby', 'gap'] })
  const ms = () => now().getTime()
  const running = (kind) => get('SELECT * FROM events WHERE kind=? AND ended IS NULL ORDER BY started DESC LIMIT 1', kind) ?? null
  // Next feed is the usual gap after the last one started: the average of
  // recent gaps once there are enough, otherwise the gap set here.
  const next = () => { const starts = all("SELECT started FROM events WHERE kind='feed' ORDER BY started DESC LIMIT 8").map((r) => r.started); if (!starts.length) return null; const gaps = starts.slice(0, -1).map((s, i) => s - starts[i + 1]).filter((g) => g > 45 * 60000 && g < 8 * 3600000); const gap = gaps.length >= 3 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : Number(setting('gap')) * 60000; return Math.round(starts[0] + gap) }
  const lastSide = () => get("SELECT detail FROM events WHERE kind='feed' AND detail<>'bottle' ORDER BY started DESC LIMIT 1")?.detail ?? null
  const totals = () => Array.from({ length: 7 }, (_, i) => { const d = addDays(isoDay(now()), i - 6); const from = new Date(d + 'T00:00:00').getTime(), to = new Date(addDays(d, 1) + 'T00:00:00').getTime(); const rows = all('SELECT * FROM events WHERE started>=? AND started<?', from, to); return { date: d, feeds: rows.filter((r) => r.kind === 'feed').length, ml: rows.reduce((t, r) => t + (r.ml || 0), 0), nappies: rows.filter((r) => r.kind === 'nappy').length, sleep: Math.round(rows.filter((r) => r.kind === 'sleep' && r.ended).reduce((t, r) => t + (r.ended - r.started), 0) / 360000) / 10 } })
  const start = (b, user) => tx(() => { must(Object.hasOwn(KINDS, b.kind) && KINDS[b.kind].includes(b.detail), 'Unknown entry'); const ago = int(b.ago || 0, 'Minutes ago', 0, 1440); const at = ms() - ago * 60000; if (b.kind !== 'nappy') run('UPDATE events SET ended=? WHERE kind=? AND ended IS NULL', at, b.kind); const instant = b.kind === 'nappy' || b.detail === 'bottle'; run('INSERT INTO events VALUES(?,?,?,?,?,?,?,?)', id(), b.kind, b.detail, at, instant ? at : null, b.ml ? int(b.ml, 'ml', 1, 500) : null, text(b.note, 150), user.name) })
  const stop = (kind) => { const e = running(kind); must(e, 'Nothing running', 409); run('UPDATE events SET ended=? WHERE id=?', Math.min(ms(), e.started + (kind === 'sleep' ? 16 : 2) * 3600000), e.id) }

  route('GET', '/api/night', 'staff', () => ({ now: ms(), baby: setting('baby'), feeding: running('feed'), sleeping: running('sleep'), next: next(), lastSide: lastSide(), recent: all('SELECT * FROM events ORDER BY started DESC, rowid DESC LIMIT 25').map((e) => ({ ...e, stage: !e.ended ? 'warming' : 'fed' })), totals: totals() }))
  route('POST', '/api/events', 'staff', ({ body, user }) => start(body, user))
  route('POST', '/api/events/stop', 'staff', ({ body }) => stop(body.kind === 'sleep' ? 'sleep' : 'feed'))
  route('DELETE', '/api/events/:id', 'staff', ({ params }) => { must(run('DELETE FROM events WHERE id=?', params.id).changes, 'Not found', 404) })
  route('GET', '/api/export', 'staff', () => ({ rows: [['started', 'ended', 'kind', 'detail', 'ml', 'note', 'by'], ...all('SELECT * FROM events ORDER BY started').map((e) => [new Date(e.started).toISOString(), e.ended ? new Date(e.ended).toISOString() : '', e.kind, e.detail, e.ml ?? '', e.note, e.who])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'baby_log_today', description: 'Feeds, millilitres, nappies and sleep hours per day, last feed and when the next is likely. A log, not medical advice.', inputSchema: object({}), run: () => ({ days: totals(), last_feed: get("SELECT started FROM events WHERE kind='feed' ORDER BY started DESC LIMIT 1")?.started ? new Date(get("SELECT started FROM events WHERE kind='feed' ORDER BY started DESC LIMIT 1").started).toISOString() : null, next_likely: next() ? new Date(next()).toISOString() : null }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Nightfeed is running: http://localhost:${await build().listen()}`)
