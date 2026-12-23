// Fastlane Timer: eating windows without fuss. A chosen pattern, a fast started
// and ended with one tap or scheduled ahead, a live countdown, and history with
// how often the aim was reached. Long fasts are refused.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS aims(person TEXT PRIMARY KEY, hours INTEGER NOT NULL, adult INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS fasts(id TEXT PRIMARY KEY, person TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER, hours INTEGER NOT NULL, feel TEXT NOT NULL DEFAULT '');
`
const HOUR = 3600000
const PATTERNS = [[12, '12:12'], [14, '14:10'], [16, '16:8'], [18, '18:6']]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fastlane-timer', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3211), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Fastlane' }) })
  const { route, all, get, run, emit, now } = app
  common(app, { editable: ['home'] })
  const aim = (pid) => get('SELECT * FROM aims WHERE person=?', pid) ?? { hours: 14, adult: 0 }
  const current = (pid) => get('SELECT * FROM fasts WHERE person=? AND ends IS NULL', pid)
  const view = (f) => { const t = now().getTime(); const length = ((f.ends ?? t) - f.starts) / HOUR; return { ...f, stage: f.ends ? 'completed' : f.starts > t ? 'scheduled' : 'fasting', length: Math.max(0, Math.round(length * 10) / 10), reached: length >= f.hours } }
  const overview = (pid) => { const a = aim(pid), c = current(pid); const past = all('SELECT * FROM fasts WHERE person=? AND ends IS NOT NULL ORDER BY ends DESC LIMIT 30', pid).map(view); let streak = 0; for (const f of past) { if (!f.reached) break; streak++ } return { now: now().getTime(), patterns: PATTERNS.map(([hours, name]) => ({ hours, name })), hours: a.hours, adult: !!a.adult, current: c ? view(c) : null, past, reached: past.length ? Math.round((past.filter((f) => f.reached).length / past.length) * 100) : 0, streak } }
  // A fast may be back-dated to the last meal or set up to two days ahead.
  const start = (pid, b) => { const a = aim(pid); must(a.adult, 'Please confirm the safety note first', 409); must(!current(pid), 'A fast is already set', 409); const t = now().getTime(); const starts = b.at ? Date.parse(b.at) : t; must(starts > t - 24 * HOUR && starts < t + 48 * HOUR, 'Within the last day or the next two'); const last = get('SELECT ends FROM fasts WHERE person=? ORDER BY ends DESC LIMIT 1', pid); must(!last?.ends || starts >= last.ends, 'That overlaps your last fast', 409); run('INSERT INTO fasts(id,person,starts,hours) VALUES(?,?,?,?)', id(), pid, starts, a.hours) }
  const stop = (pid, b) => { const c = current(pid); must(c, 'No fast running', 409); const t = now().getTime(); if (c.starts > t) { run('DELETE FROM fasts WHERE id=?', c.id); return } run('UPDATE fasts SET ends=?, feel=? WHERE id=?', Math.min(t, c.starts + 24 * HOUR), str(b.feel || 'Fine', 'How did it feel', 60), c.id); if (t - c.starts >= c.hours * HOUR) emit('fast.reached', { hours: c.hours }) }

  route('GET', '/api/overview', 'staff', ({ user }) => overview(user.id))
  route('POST', '/api/aim', 'staff', ({ user, body }) => { const hours = int(body.hours, 'Hours', 12, 18); must(body.adult === true, 'This timer is for healthy adults: please confirm'); run('INSERT INTO aims VALUES(?,?,1) ON CONFLICT(person) DO UPDATE SET hours=excluded.hours, adult=1', user.id, hours); return overview(user.id) })
  route('POST', '/api/start', 'staff', ({ user, body }) => { start(user.id, body); return overview(user.id) })
  route('POST', '/api/stop', 'staff', ({ user, body }) => { stop(user.id, body); return overview(user.id) })
  route('DELETE', '/api/fasts/:id', 'staff', ({ user, params }) => { run('DELETE FROM fasts WHERE id=? AND person=?', params.id, user.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'fast_status', description: 'The owner’s current fast, hours in and aim', inputSchema: object({}), run: () => { const o = overview(owner()); return o.current ? { stage: o.current.stage, hours_in: o.current.length, aim: o.current.hours } : { stage: 'eating window', aim: o.hours } } },
    { name: 'fasting_history', description: 'Recent fasts and how often the aim was reached', inputSchema: object({}), run: () => { const o = overview(owner()); return { reached_percent: o.reached, streak: o.streak, past: o.past.map((f) => ({ day: isoDay(new Date(f.ends)), hours: f.length, aim: f.hours })) } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fastlane Timer is running: http://localhost:${await build().listen()}`)
