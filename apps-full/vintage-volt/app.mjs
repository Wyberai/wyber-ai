// Vintage Volt: old hi-fi, serviced and warranted. Each unit is one of a kind:
// bought in, worked on at the bench with parts and hours recorded, passed on
// test, then sold once with a warranty. Faults come back against the serial.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS units(id TEXT PRIMARY KEY, serial TEXT UNIQUE NOT NULL, maker TEXT NOT NULL, model TEXT NOT NULL, kind TEXT NOT NULL, year INTEGER NOT NULL, grade TEXT NOT NULL, cost INTEGER NOT NULL, price INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'bench', story TEXT NOT NULL DEFAULT '', bought TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS work(id TEXT PRIMARY KEY, unit TEXT NOT NULL REFERENCES units(id), done TEXT NOT NULL, part_cost INTEGER NOT NULL, minutes INTEGER NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tests(unit TEXT PRIMARY KEY, checks TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, unit TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL, held_until TEXT, sold TEXT, warranty_until TEXT);
CREATE TABLE IF NOT EXISTS faults(id TEXT PRIMARY KEY, sale TEXT NOT NULL REFERENCES sales(id), what TEXT NOT NULL, at TEXT NOT NULL, in_warranty INTEGER NOT NULL, fixed TEXT, answer TEXT NOT NULL DEFAULT '');
`
export const CHECKS = ['Powers on safely', 'Insulation tested', 'Both channels', 'Controls clean', 'Run for two hours']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'vintage-volt', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3138), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Vintage Volt', currency: 'USD', warranty: '180', hold: '3' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop', 'currency', 'warranty', 'hold'] })
  const today = () => isoDay(now())

  // Holds lapse by themselves.
  const sweep = () => { for (const s of all("SELECT * FROM sales WHERE state='held' AND held_until<?", today())) { run("UPDATE sales SET state='lapsed' WHERE id=?", s.id); run("UPDATE units SET state='tested' WHERE id=? AND state='reserved'", s.unit) } }
  const unit = (u) => { sweep(); const x = get('SELECT * FROM units WHERE id=?', String(u)); must(x, 'Unit not found', 404); return x }
  const workOf = (uid) => all('SELECT done, part_cost, minutes, who, at FROM work WHERE unit=? ORDER BY rowid', uid)
  const units = () => { sweep(); return all("SELECT * FROM units ORDER BY state='sold', maker, model").map((u) => { const work = workOf(u.id), t = get('SELECT * FROM tests WHERE unit=?', u.id); const spent = u.cost + work.reduce((s, w) => s + w.part_cost, 0); return { ...u, work, tested: t ? { at: t.at, who: t.who } : null, spent, margin: u.price ? u.price - spent : null } }) }

  const addWork = (uid, b, user) => tx(() => { const u = unit(uid); must(['bench', 'tested'].includes(u.state), `This unit is ${u.state}`, 409); run('INSERT INTO work VALUES(?,?,?,?,?,?,?)', id(), u.id, str(b.done, 'What was done', 200), int(b.part_cost || 0, 'Parts', 0, 1e7), int(b.minutes, 'Minutes', 1, 6000), user.name, today()); run('DELETE FROM tests WHERE unit=?', u.id); run("UPDATE units SET state='bench' WHERE id=?", u.id) })
  // Every check must pass; any later work voids the test.
  const test_ = (uid, b, user) => tx(() => { const u = unit(uid); must(u.state === 'bench', 'Not on the bench', 409); const got = new Set(Array.isArray(b.checks) ? b.checks : []); const missed = CHECKS.filter((c) => !got.has(c)); must(!missed.length, `Not passed: ${missed.join(', ')}`, 409); const price = int(b.price, 'Price', 1, 1e8); run('INSERT INTO tests VALUES(?,?,?,?) ON CONFLICT(unit) DO UPDATE SET checks=excluded.checks, who=excluded.who, at=excluded.at', u.id, CHECKS.join(', '), user.name, today()); run("UPDATE units SET state='tested', price=? WHERE id=?", price, u.id); audit(user.name, `${u.serial} passed`); emit('unit.listed', { serial: u.serial }) })
  const reserve = (b) => tx(() => { const u = unit(b.unit); must(u.state === 'tested', 'Someone has got there first', 409); const token = id() + id(), to = email(b.email), until = addDays(today(), Number(setting('hold'))); run("INSERT INTO sales(id,token,unit,name,email,price,state,held_until) VALUES(?,?,?,?,?,?,'held',?)", id(), token, u.id, str(b.name, 'Name', 60), to, u.price, until); run("UPDATE units SET state='reserved' WHERE id=?", u.id); notify(to, `The ${u.maker} ${u.model} is held for you until ${until}`, `/?mine=${token}`); emit('unit.reserved', { serial: u.serial }); return { token, until } })
  const sell = (sid, user) => tx(() => { sweep(); const s = get('SELECT * FROM sales WHERE id=?', String(sid)); must(s && s.state === 'held', 'That hold is over', 409); const until = addDays(today(), Number(setting('warranty'))); run("UPDATE sales SET state='sold', sold=?, warranty_until=? WHERE id=?", today(), until, s.id); run("UPDATE units SET state='sold' WHERE id=?", s.unit); notify(s.email, 'Your receipt and warranty', `Warranty to ${until}. /?mine=${s.token}`); audit(user.name, 'sold') })
  const bySale = (t) => { sweep(); const s = get('SELECT * FROM sales WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const report = (s, b) => { must(s.state === 'sold', 'Only after purchase', 409); run('INSERT INTO faults(id,sale,what,at,in_warranty) VALUES(?,?,?,?,?)', id(), s.id, str(b.what, 'What is wrong', 500), today(), today() <= s.warranty_until ? 1 : 0); emit('fault.reported', {}) }

  route('GET', '/api/bench', 'staff', () => ({ today: today(), currency: setting('currency'), checks: CHECKS, units: units(), holds: all("SELECT s.id, s.name, s.email, s.price, s.held_until, u.serial, u.maker, u.model FROM sales s JOIN units u ON u.id=s.unit WHERE s.state='held'"), faults: all('SELECT f.id, f.what, f.at, f.in_warranty, f.fixed, f.answer, s.name, s.email, u.serial FROM faults f JOIN sales s ON s.id=f.sale JOIN units u ON u.id=s.unit ORDER BY f.fixed IS NOT NULL, f.at DESC') }))
  route('POST', '/api/units', 'staff', ({ body }) => { const serial = str(body.serial, 'Serial', 40).toUpperCase(); must(!get('SELECT 1 FROM units WHERE serial=?', serial), 'That serial is already recorded', 409); run('INSERT INTO units(id,serial,maker,model,kind,year,grade,cost,story,bought) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), serial, str(body.maker, 'Maker', 40), str(body.model, 'Model', 40), str(body.kind, 'Type', 30), int(body.year, 'Year', 1920, 2030), str(body.grade, 'Grade', 20), int(body.cost, 'Paid', 0, 1e8), text(body.story, 300), today()) })
  route('POST', '/api/units/:id/work', 'staff', ({ params, body, user }) => addWork(params.id, body, user))
  route('POST', '/api/units/:id/pass', 'staff', ({ params, body, user }) => test_(params.id, body, user))
  route('POST', '/api/sales/:id/sold', 'staff', ({ params, user }) => sell(params.id, user))
  route('POST', '/api/faults/:id/fixed', 'staff', ({ params, body, user }) => { const r = run('UPDATE faults SET fixed=?, answer=? WHERE id=? AND fixed IS NULL', today(), str(body.answer, 'What was done', 300), params.id); must(r.changes, 'Already closed', 409); audit(user.name, 'fault closed') })

  const publicUnits = () => units().filter((u) => ['tested', 'reserved', 'sold'].includes(u.state)).map(({ cost, spent, margin, bought, tested, work, ...u }) => ({ ...u, tested: tested?.at, work: work.map((w) => w.done) }))
  route('GET', '/api/public/units', 'anyone', () => ({ shop: setting('shop'), currency: setting('currency'), warranty: Number(setting('warranty')), units: publicUnits() }))
  route('POST', '/api/public/reserve', 'anyone', ({ body, req }) => { limit('volt:' + req.socket.remoteAddress, 8); return reserve(body) })
  const view = (s) => { const u = get('SELECT * FROM units WHERE id=?', s.unit); return { shop: setting('shop'), currency: setting('currency'), maker: u.maker, model: u.model, serial: u.serial, price: s.price, state: s.state, held_until: s.held_until, sold: s.sold, warranty_until: s.warranty_until, work: workOf(u.id).map((w) => w.done), faults: all('SELECT what, at, fixed, answer FROM faults WHERE sale=? ORDER BY at', s.id) } }
  route('GET', '/api/public/sale/:token', 'anyone', ({ params }) => view(bySale(params.token)))
  route('POST', '/api/public/sale/:token/fault', 'anyone', ({ params, body, req }) => { limit('fault:' + req.socket.remoteAddress, 6); report(bySale(params.token), body); return view(bySale(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'for_sale', description: 'Tested units, their grade and price', inputSchema: object({}), run: () => publicUnits().filter((u) => u.state === 'tested').map((u) => ({ maker: u.maker, model: u.model, year: u.year, grade: u.grade, price: u.price, work: u.work })) },
    { name: 'bench_queue', description: 'Units waiting at the bench and open faults', inputSchema: object({}), run: () => ({ bench: units().filter((u) => u.state === 'bench').map((u) => ({ serial: u.serial, model: `${u.maker} ${u.model}`, jobs: u.work.length })), faults: all('SELECT u.serial, f.what, f.in_warranty FROM faults f JOIN sales s ON s.id=f.sale JOIN units u ON u.id=s.unit WHERE f.fixed IS NULL') }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Vintage Volt is running: http://localhost:${await build().listen()}`)
