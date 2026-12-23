// Napnest: baby sleep at a glance. One tap to say a baby is settling, asleep or
// awake, shared by everyone who looks after them, with today's total, night
// wakes, the usual time awake and the last week.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS babies(id TEXT PRIMARY KEY, name TEXT NOT NULL, born TEXT NOT NULL, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sleeps(id TEXT PRIMARY KEY, baby TEXT NOT NULL REFERENCES babies(id), settling INTEGER, asleep INTEGER, awake INTEGER, how TEXT NOT NULL DEFAULT '', by_ TEXT NOT NULL);
`
const MIN = 60000
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'napnest', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3210), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Napnest', nightFrom: '19', nightTo: '7' }) })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['home', 'nightFrom', 'nightTo'] })
  const today = () => isoDay(now())
  const midnight = (date) => new Date(date + 'T00:00:00').getTime()
  const night = (ms) => { const h_ = new Date(ms).getHours(); return h_ >= Number(setting('nightFrom')) || h_ < Number(setting('nightTo')) }
  const babies = () => all('SELECT * FROM babies WHERE off=0 ORDER BY born')
  const baby = (bid) => { const b = get('SELECT * FROM babies WHERE id=? AND off=0', String(bid)); must(b, 'Baby not found', 404); return b }
  const open = (bid) => get('SELECT * FROM sleeps WHERE baby=? AND awake IS NULL', bid)
  // Minutes asleep between two instants, counting only the part inside them.
  const slept = (bid, from, to) => all('SELECT asleep, awake FROM sleeps WHERE baby=? AND asleep IS NOT NULL AND asleep<? AND COALESCE(awake,?)>?', bid, to, now().getTime(), from).reduce((s, x) => s + Math.max(0, Math.min(x.awake ?? now().getTime(), to) - Math.max(x.asleep, from)), 0) / MIN
  const view = (b) => {
    const o = open(b.id), stage = !o ? 'awake' : o.asleep ? 'asleep' : 'settling'
    const last = get('SELECT awake FROM sleeps WHERE baby=? AND awake IS NOT NULL ORDER BY awake DESC LIMIT 1', b.id)
    const since = o ? o.asleep ?? o.settling : last?.awake ?? null
    const done = all('SELECT asleep, awake FROM sleeps WHERE baby=? AND asleep IS NOT NULL AND awake IS NOT NULL ORDER BY asleep DESC LIMIT 20', b.id).reverse()
    const gaps = done.slice(1).map((s, i) => (s.asleep - done[i].awake) / MIN).filter((g) => g > 0 && g < 360)
    const usualAwake = gaps.length >= 3 ? Math.round(gaps.sort((a, c) => a - c)[Math.floor(gaps.length / 2)]) : null
    return { id: b.id, name: b.name, born: b.born, stage, since, usualAwake, today: Math.round(slept(b.id, midnight(today()), now().getTime())), wakes: get('SELECT COUNT(*) n FROM sleeps WHERE baby=? AND awake>? AND asleep IS NOT NULL', b.id, now().getTime() - 12 * 3600000) && all('SELECT awake FROM sleeps WHERE baby=? AND asleep IS NOT NULL AND awake>?', b.id, now().getTime() - 12 * 3600000).filter((x) => night(x.awake) && new Date(x.awake).getHours() !== Number(setting('nightTo')) - 1).length, week: Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map((date) => ({ date, minutes: Math.round(slept(b.id, midnight(date), midnight(addDays(date, 1)))) })), sleeps: all('SELECT * FROM sleeps WHERE baby=? ORDER BY COALESCE(asleep, settling) DESC LIMIT 12', b.id).map((s) => ({ ...s, minutes: s.asleep ? Math.round(((s.awake ?? now().getTime()) - s.asleep) / MIN) : 0 })) }
  }
  // Settling then asleep then awake. Going straight to asleep is fine.
  const mark = (bid, state, b, user) => tx(() => { const x = baby(bid), o = open(x.id), t = now().getTime(); if (state === 'settling') { must(!o, 'Already settling or asleep', 409); run('INSERT INTO sleeps(id,baby,settling,by_) VALUES(?,?,?,?)', id(), x.id, t, user.name) } else if (state === 'asleep') { must(!o?.asleep, 'Already asleep', 409); if (o) run('UPDATE sleeps SET asleep=? WHERE id=?', t, o.id); else run('INSERT INTO sleeps(id,baby,asleep,by_) VALUES(?,?,?,?)', id(), x.id, t, user.name) } else { must(state === 'awake' && o, 'Already awake', 409); run('UPDATE sleeps SET awake=?, how=? WHERE id=?', t, text(b.how, 100), o.id) } return view(x) })
  const past = (bid, b, user) => { const x = baby(bid); const from = Date.parse(b.asleep), to = Date.parse(b.awake); must(from > 0 && to > from && to - from <= 16 * 3600000 && to <= now().getTime(), 'Check the times'); must(!get('SELECT 1 FROM sleeps WHERE baby=? AND asleep<? AND COALESCE(awake,?)>?', x.id, to, now().getTime(), from), 'That overlaps another sleep', 409); run('INSERT INTO sleeps(id,baby,asleep,awake,how,by_) VALUES(?,?,?,?,?,?)', id(), x.id, from, to, text(b.how, 100), user.name) }

  route('GET', '/api/nest', 'staff', () => ({ home: setting('home'), now: now().getTime(), babies: babies().map(view) }))
  route('POST', '/api/babies', 'owner', ({ body }) => { const born = day(body.born); must(born <= today(), 'Born date is in the future'); run('INSERT INTO babies(id,name,born) VALUES(?,?,?)', id(), str(body.name, 'Name', 40), born) })
  route('DELETE', '/api/babies/:id', 'owner', ({ params, user }) => { run('UPDATE babies SET off=1 WHERE id=?', baby(params.id).id); audit(user.name, 'removed a baby') })
  route('POST', '/api/babies/:id/past', 'staff', ({ params, body, user }) => past(params.id, body, user))
  route('POST', '/api/babies/:id/:state', 'staff', ({ params, body, user }) => mark(params.id, params.state, body, user))
  route('DELETE', '/api/sleeps/:id', 'staff', ({ params, user }) => { run('DELETE FROM sleeps WHERE id=?', params.id); audit(user.name, 'deleted a sleep') })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'baby_sleep_now', description: 'Whether each baby is asleep, since when, and sleep so far today', inputSchema: object({}), run: () => babies().map(view).map(({ name, stage, since, today: t, usualAwake }) => ({ name, stage, since: since && new Date(since).toISOString(), minutes_today: t, usual_awake_minutes: usualAwake })) },
    { name: 'sleep_week', description: 'Minutes slept each of the last seven days', inputSchema: object({}), run: () => babies().map(view).map(({ name, week }) => ({ name, week })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Napnest is running: http://localhost:${await build().listen()}`)
