// Raceday: enter the run, get your number. Races with a limit and tiered
// prices, numbers assigned at entry, a waiting list, check-in on the day, and
// finish times with places by category.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS races(id TEXT PRIMARY KEY, name TEXT NOT NULL, km REAL NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, places INTEGER NOT NULL, early INTEGER NOT NULL, early_until TEXT NOT NULL, price INTEGER NOT NULL, closes TEXT NOT NULL, min_age INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, race TEXT NOT NULL REFERENCES races(id), bib INTEGER, name TEXT NOT NULL, email TEXT NOT NULL, born INTEGER NOT NULL, category TEXT NOT NULL, club TEXT NOT NULL, contact TEXT NOT NULL, state TEXT NOT NULL, price INTEGER NOT NULL, paid TEXT, checked TEXT, seconds INTEGER);
`
export const clock = (s) => (s === null || s === undefined ? '' : `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`)
export function parseTime(t) { const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d\d)$/.exec(String(t).trim()); if (!m || Number(m[3]) > 59 || Number(m[2]) > 59) return null; return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'raceday', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3133), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { club: 'Raceday', currency: 'USD' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['club', 'currency'] })
  const today = () => isoDay(now())

  const race = (r) => { const x = get('SELECT * FROM races WHERE id=?', String(r)); must(x, 'Race not found', 404); return x }
  const taken = (rid) => get("SELECT COUNT(*) n FROM entries WHERE race=? AND state='entered'", rid).n
  const shape = (r) => { const n = taken(r.id); return { ...r, entered: n, stage: today() > r.closes || n >= r.places ? 'closed' : n >= r.places * 0.9 || addDays(today(), 5) > r.closes ? 'closing' : 'open', full: n >= r.places, waiting: get("SELECT COUNT(*) n FROM entries WHERE race=? AND state='waiting'", r.id).n, fee: today() <= r.early_until ? r.early : r.price } }
  const races = () => all('SELECT * FROM races ORDER BY date, km').map(shape)
  // Age on race day decides the category.
  const category = (born, sex, date) => { const age = Number(date.slice(0, 4)) - born; return `${sex} ${age < 18 ? 'junior' : age < 40 ? 'senior' : age < 50 ? '40+' : age < 60 ? '50+' : '60+'}` }
  const nextBib = (rid) => (get('SELECT MAX(bib) n FROM entries WHERE race=?', rid).n ?? 100) + 1

  const enter = (b) => tx(() => { const r = shape(race(b.race)); must(today() <= r.closes, 'Entries have closed', 409); const born = int(b.born, 'Year of birth', 1920, Number(today().slice(0, 4))); must(Number(r.date.slice(0, 4)) - born >= r.min_age, `Runners must be ${r.min_age} or over`); must(['F', 'M', 'X'].includes(b.sex), 'Choose a category'); const to = email(b.email), name = str(b.name, 'Name', 60); must(!get("SELECT 1 FROM entries WHERE race=? AND email=? AND name=? AND state<>'withdrawn'", r.id, to, name), 'Already entered', 409); const state = r.full ? 'waiting' : 'entered', token = id() + id(), bib = state === 'entered' ? nextBib(r.id) : null; run('INSERT INTO entries(id,token,race,bib,name,email,born,category,club,contact,state,price) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, r.id, bib, name, to, born, category(born, b.sex, r.date), String(b.club ?? '').slice(0, 60), str(b.contact, 'Emergency contact', 80), state, r.fee); notify(to, bib ? `${r.name}: your number is ${bib}` : `${r.name}: you are on the waiting list`, `/?entry=${token}`); emit('runner.entered', { race: r.name, state }); return { token, bib, state } })
  const withdraw = (e) => tx(() => { const r = race(e.race); must(['entered', 'waiting'].includes(e.state), 'Already withdrawn', 409); must(today() < r.date && e.seconds === null, 'Too late to withdraw', 409); run("UPDATE entries SET state='withdrawn' WHERE id=?", e.id); if (e.state === 'entered') { const w = get("SELECT * FROM entries WHERE race=? AND state='waiting' ORDER BY rowid", r.id); if (w) { const bib = nextBib(r.id); run("UPDATE entries SET state='entered', bib=? WHERE id=?", bib, w.id); notify(w.email, `${r.name}: you are in, number ${bib}`, `/?entry=${w.token}`) } } })
  const results = (rid) => { const rows = all('SELECT bib, name, club, category, seconds FROM entries WHERE race=? AND seconds IS NOT NULL ORDER BY seconds', rid); const seen = {}; return rows.map((x, i) => ({ ...x, place: i + 1, categoryPlace: (seen[x.category] = (seen[x.category] ?? 0) + 1), time: clock(x.seconds) })) }
  const finish = (rid, b, user) => { const r = race(rid); must(today() >= r.date, 'The race has not been run', 409); const secs = parseTime(b.time); must(secs, 'Time like 42:10 or 1:02:30'); const res = run("UPDATE entries SET seconds=? WHERE race=? AND bib=? AND state='entered'", secs, r.id, int(b.bib, 'Number', 1, 100000)); must(res.changes, 'No runner with that number', 404); audit(user.name, `time for ${b.bib}`) }

  route('GET', '/api/office', 'staff', () => ({ today: today(), currency: setting('currency'), races: races().map((r) => ({ ...r, results: results(r.id), entries: all("SELECT id, bib, name, email, category, club, contact, state, price, paid, checked FROM entries WHERE race=? AND state<>'withdrawn' ORDER BY state, bib", r.id) })) }))
  route('POST', '/api/races', 'owner', ({ body }) => { const date = day(body.date); must(date >= today(), 'Pick a date ahead'); const closes = day(body.closes), early_until = day(body.early_until); must(closes <= date, 'Entries close before the race'); const km = Number(body.km); must(km > 0 && km < 500, 'Distance in km'); run('INSERT INTO races VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), str(body.name, 'Race', 80), km, date, str(body.start, 'Start time', 5), int(body.places, 'Places', 1, 100000), int(body.early, 'Early price', 0, 1e7), early_until, int(body.price, 'Price', 0, 1e7), closes, int(body.min_age, 'Minimum age', 0, 99)) })
  route('POST', '/api/entries/:id/check', 'staff', ({ params }) => { const e = get('SELECT * FROM entries WHERE id=?', params.id); must(e && e.state === 'entered', 'Not entered', 409); must(e.paid, 'Entry is not paid', 409); must(!e.checked, 'Already checked in', 409); run('UPDATE entries SET checked=? WHERE id=?', today(), e.id) })
  route('POST', '/api/entries/:id/paid', 'staff', ({ params, user }) => { const r = run('UPDATE entries SET paid=? WHERE id=? AND paid IS NULL', today(), params.id); must(r.changes, 'Already paid', 409); audit(user.name, 'entry fee received') })
  route('POST', '/api/races/:id/finish', 'staff', ({ params, body, user }) => finish(params.id, body, user))

  route('GET', '/api/public/races', 'anyone', () => ({ club: setting('club'), currency: setting('currency'), races: races().map((r) => ({ id: r.id, name: r.name, km: r.km, date: r.date, start: r.start, fee: r.fee, min_age: r.min_age, closes: r.closes, stage: r.stage, full: r.full, left: Math.max(0, r.places - r.entered), results: results(r.id).map(({ seconds, ...x }) => x) })) }))
  route('POST', '/api/public/enter', 'anyone', ({ body, req }) => { limit('enter:' + req.socket.remoteAddress, 15); return enter(body) })
  const byToken = (t) => { const e = get('SELECT * FROM entries WHERE token=?', t); must(e, 'Entry not found', 404); return e }
  const view = (e) => { const r = race(e.race); return { club: setting('club'), currency: setting('currency'), race: r.name, date: r.date, start: r.start, name: e.name, bib: e.bib, category: e.category, state: e.state, price: e.price, paid: !!e.paid, result: results(r.id).find((x) => x.bib === e.bib) ?? null, canWithdraw: ['entered', 'waiting'].includes(e.state) && today() < r.date } }
  route('GET', '/api/public/entry/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/entry/:token/withdraw', 'anyone', ({ params }) => { withdraw(byToken(params.token)); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'race_entries', description: 'Entry counts and unpaid per race', inputSchema: object({}), run: () => races().map((r) => ({ race: r.name, date: r.date, entered: r.entered, places: r.places, waiting: r.waiting, unpaid: get("SELECT COUNT(*) n FROM entries WHERE race=? AND state='entered' AND paid IS NULL", r.id).n })) },
    { name: 'results', description: 'Finishing order for each race with times', inputSchema: object({}), run: () => races().map((r) => ({ race: r.name, results: results(r.id).map(({ seconds, ...x }) => x) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Raceday is running: http://localhost:${await build().listen()}`)
