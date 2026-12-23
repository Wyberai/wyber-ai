// Quitline: smoke-free days that add up. A quit date, what it saves, cravings
// logged with what set them off, a three-minute breathing wait, an honest
// record of slips, and a supporter link that shows only the days.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS quits(person TEXT PRIMARY KEY, date TEXT NOT NULL, per_day INTEGER NOT NULL, pack_price INTEGER NOT NULL, pack_size INTEGER NOT NULL, why TEXT NOT NULL, share TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS days(person TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL, smoked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(person, date));
CREATE TABLE IF NOT EXISTS cravings(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, hour INTEGER NOT NULL, trigger_ TEXT NOT NULL, strength INTEGER NOT NULL, passed INTEGER NOT NULL);
`
const TRIGGERS = ['coffee', 'after a meal', 'stress', 'drinking', 'boredom', 'other people', 'waking up', 'something else']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'quitline-coach', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3273), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { service: 'Quitline', currency: 'USD', helpline: '' }) })
  const { route, all, get, run, tx, now, limit } = app
  const { setting } = common(app, { editable: ['service', 'currency', 'helpline'], onRemove: (pid) => { for (const t of ['quits', 'days', 'cravings']) run(`DELETE FROM ${t} WHERE person=?`, pid) } })
  const today = () => isoDay(now())
  const quit = (pid) => get('SELECT * FROM quits WHERE person=?', pid)
  // Every day since quitting counts unless it was marked as smoked. A slip
  // restarts the current run but never wipes the total.
  const summary = (pid) => { const q = quit(pid); if (!q) return null; const slips = new Map(all('SELECT * FROM days WHERE person=?', pid).map((d) => [d.date, d])); const list = []; for (let d = q.date; d <= today(); d = addDays(d, 1)) list.push({ date: d, stage: slips.get(d)?.state === 'wobbled' ? 'wobbled' : d === today() ? 'today' : 'held firm', smoked: slips.get(d)?.smoked ?? 0 }); const free = list.filter((d) => d.stage === 'held firm').length; let run_ = 0; for (let i = list.length - 1; i >= 0 && list[i].stage !== 'wobbled'; i--) if (list[i].stage === 'held firm') run_++; const smoked = list.reduce((t, d) => t + d.smoked, 0); const not = Math.max(0, free * q.per_day); return { date: q.date, why: q.why, share: q.share, startsIn: q.date > today() ? Math.round((Date.parse(q.date) - Date.parse(today())) / 86400000) : 0, free, run: run_, smoked, notSmoked: not, saved: Math.round((not / q.pack_size) * q.pack_price), recent: list.slice(-28) } }
  const insights = (pid) => ({ triggers: all('SELECT trigger_ name, COUNT(*) value FROM cravings WHERE person=? GROUP BY trigger_ ORDER BY value DESC', pid), total: get('SELECT COUNT(*) n FROM cravings WHERE person=?', pid).n, passed: get('SELECT COUNT(*) n FROM cravings WHERE person=? AND passed=1', pid).n, hour: get('SELECT hour, COUNT(*) n FROM cravings WHERE person=? GROUP BY hour ORDER BY n DESC LIMIT 1', pid)?.hour ?? null })
  const plan = (b, pid) => { const date = day(b.date); must(date >= addDays(today(), -365) && date <= addDays(today(), 60), 'A quit date within the last year or the next two months'); const share = quit(pid)?.share ?? id() + id(); run('INSERT INTO quits VALUES(?,?,?,?,?,?,?) ON CONFLICT(person) DO UPDATE SET date=excluded.date, per_day=excluded.per_day, pack_price=excluded.pack_price, pack_size=excluded.pack_size, why=excluded.why', pid, date, int(b.perDay, 'Cigarettes a day', 1, 200), int(b.packPrice, 'Pack price', 0, 100000), int(b.packSize || 20, 'Cigarettes in a pack', 1, 100), text(b.why, 200), share) }
  const slip = (b, pid) => tx(() => { const q = quit(pid); must(q, 'Set your quit date first', 409); const date = b.date ? day(b.date) : today(); must(date >= q.date && date <= today(), 'A day since you quit'); const n = int(b.smoked, 'How many', 0, 200); if (!n) return run('DELETE FROM days WHERE person=? AND date=?', pid, date) && undefined; run("INSERT INTO days VALUES(?,?,'wobbled',?) ON CONFLICT(person,date) DO UPDATE SET smoked=excluded.smoked", pid, date, n) })
  const craving = (b, pid) => { must(TRIGGERS.includes(b.trigger), 'What set it off?'); run('INSERT INTO cravings VALUES(?,?,?,?,?,?,?)', id(), pid, today(), now().getHours(), b.trigger, int(b.strength || 3, 'Strength', 1, 5), b.passed === false ? 0 : 1) }

  route('GET', '/api/quit', 'staff', ({ user }) => ({ today: today(), currency: setting('currency'), helpline: setting('helpline'), triggers: TRIGGERS, quit: summary(user.id), insights: insights(user.id) }))
  route('POST', '/api/quit', 'staff', ({ body, user }) => plan(body, user.id))
  route('POST', '/api/smoked', 'staff', ({ body, user }) => slip(body, user.id))
  route('POST', '/api/cravings', 'staff', ({ body, user }) => craving(body, user.id))
  route('GET', '/api/public/support/:token', 'anyone', ({ params, req }) => { limit('sup:' + req.socket.remoteAddress, 60); const q = get('SELECT q.person, u.name FROM quits q JOIN users u ON u.id=q.person WHERE q.share=?', params.token); must(q, 'Not found', 404); const s = summary(q.person); return { service: setting('service'), name: q.name.split(' ')[0], free: s.free, run: s.run, date: s.date } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push({ name: 'quit_progress', description: 'The owner’s smoke-free days, current run, money saved and top craving triggers', inputSchema: object({}), run: () => { const s = summary(owner()); if (!s) return { quit_date: null }; return { quit_date: s.date, smoke_free_days: s.free, current_run: s.run, saved: s.saved / 100, triggers: insights(owner()).triggers.slice(0, 3) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Quitline is running: http://localhost:${await build().listen()}`)
