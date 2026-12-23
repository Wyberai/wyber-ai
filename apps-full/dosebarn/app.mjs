// Dosebarn: livestock treatments recorded. Animals by tag, medicines with their
// withdrawal days, courses that fall due, each dose recorded with batch and who
// gave it, a plain warning on anything still inside withdrawal, and the book
// exported for an inspector.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS animals(id TEXT PRIMARY KEY, tag TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, pen TEXT NOT NULL, gone TEXT);
CREATE TABLE IF NOT EXISTS medicines(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, meat_days INTEGER NOT NULL, milk_days INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS doses(id TEXT PRIMARY KEY, animal TEXT NOT NULL REFERENCES animals(id), medicine TEXT NOT NULL, due TEXT NOT NULL, given TEXT, amount TEXT NOT NULL DEFAULT '', batch TEXT NOT NULL DEFAULT '', who TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL, meat_clear TEXT, milk_clear TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'dosebarn', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3234), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { farm: 'Dosebarn' }) })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['farm'] })
  const today = () => isoDay(now())
  const animal = (aid) => { const a = get('SELECT * FROM animals WHERE id=? AND gone IS NULL', String(aid)); must(a, 'Animal not found', 404); return a }
  const medicines = () => all('SELECT * FROM medicines ORDER BY name')
  const holds = (aid) => { const r = get('SELECT MAX(meat_clear) meat, MAX(milk_clear) milk FROM doses WHERE animal=? AND given IS NOT NULL', aid); return { meat: r.meat > today() ? r.meat : null, milk: r.milk > today() ? r.milk : null } }
  const herd = () => all('SELECT * FROM animals WHERE gone IS NULL ORDER BY pen, tag').map((a) => ({ ...a, hold: holds(a.id) }))
  const DOSE = 'SELECT d.*, a.tag, a.pen, m.name medicine_name FROM doses d JOIN animals a ON a.id=d.animal JOIN medicines m ON m.id=d.medicine'
  const stage = (d) => (!d.given ? 'due' : d.batch && d.amount ? 'recorded' : 'given')
  const due = () => all(DOSE + ' WHERE d.given IS NULL AND a.gone IS NULL ORDER BY d.due, a.tag LIMIT 100').map((d) => ({ ...d, stage: stage(d), late: d.due < today() }))
  const given = () => all(DOSE + ' WHERE d.given IS NOT NULL ORDER BY d.given DESC, d.rowid DESC LIMIT 60').map((d) => ({ ...d, stage: stage(d) }))
  // A course books every dose ahead for each animal chosen.
  const course = (b) => tx(() => { const m = get('SELECT * FROM medicines WHERE id=?', String(b.medicine)); must(m, 'Pick a medicine', 404); const ids = Array.isArray(b.animals) ? b.animals : []; must(ids.length >= 1 && ids.length <= 200, 'Pick the animals'); const first = day(b.from || today()), count = int(b.doses || 1, 'Doses', 1, 14), every = int(b.every || 1, 'Days between', 1, 90), reason = str(b.reason, 'Reason', 120); must(first >= addDays(today(), -7), 'Start date is too old'); for (const aid of ids) { const a = animal(aid); for (let i = 0; i < count; i++) run('INSERT INTO doses(id,animal,medicine,due,reason) VALUES(?,?,?,?,?)', id(), a.id, m.id, addDays(first, i * every), reason) } return { booked: ids.length * count } })
  // Withdrawal runs from the day given, so the clear dates are fixed then.
  const give = (did, b, who) => tx(() => { const d = get('SELECT * FROM doses WHERE id=?', String(did)); must(d, 'Not found', 404); must(!d.given || !d.batch || !d.amount, 'Already in the book', 409); const m = get('SELECT * FROM medicines WHERE id=?', d.medicine); const date = d.given ?? (b.date ? day(b.date) : today()); must(date <= today() && date >= addDays(today(), -14), 'Check the date'); animal(d.animal); run('UPDATE doses SET given=?, amount=?, batch=?, who=?, meat_clear=?, milk_clear=? WHERE id=?', date, text(b.amount, 30), text(b.batch, 40), d.who || who, addDays(date, m.meat_days), addDays(date, m.milk_days), d.id) })
  const sell = (aid, user) => { const a = animal(aid), h_ = holds(a.id); must(!h_.meat, `Still in meat withdrawal until ${h_.meat}`, 409); run('UPDATE animals SET gone=? WHERE id=?', today(), a.id); run('DELETE FROM doses WHERE animal=? AND given IS NULL', a.id); audit(user.name, `${a.tag} left the farm`) }

  route('GET', '/api/barn', 'staff', () => ({ farm: setting('farm'), today: today(), animals: herd(), medicines: medicines(), due: due(), given: given() }))
  route('POST', '/api/animals', 'staff', ({ body }) => { const tag = str(body.tag, 'Tag', 30).toUpperCase(); must(!get('SELECT 1 FROM animals WHERE tag=?', tag), 'That tag is already there', 409); run('INSERT INTO animals(id,tag,kind,pen) VALUES(?,?,?,?)', id(), tag, str(body.kind, 'Kind', 30), text(body.pen, 30)) })
  route('POST', '/api/animals/:id/gone', 'owner', ({ params, user }) => sell(params.id, user))
  route('POST', '/api/medicines', 'owner', ({ body, user }) => { run('INSERT INTO medicines VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET meat_days=excluded.meat_days, milk_days=excluded.milk_days', id(), str(body.name, 'Medicine', 60), int(body.meat_days, 'Meat withdrawal days', 0, 730), int(body.milk_days, 'Milk withdrawal days', 0, 730)); audit(user.name, `set medicine ${body.name}`) })
  route('POST', '/api/courses', 'staff', ({ body }) => course(body))
  route('POST', '/api/doses/:id/give', 'staff', ({ params, body, user }) => give(params.id, body, user.name))
  route('DELETE', '/api/doses/:id', 'staff', ({ params, user }) => { const d = get('SELECT * FROM doses WHERE id=?', params.id); must(d && !d.given, 'Given doses stay in the book', 409); run('DELETE FROM doses WHERE id=?', d.id); audit(user.name, 'cancelled a dose') })
  route('GET', '/api/export', 'staff', () => ({ rows: [['date given', 'tag', 'medicine', 'amount', 'batch', 'reason', 'given by', 'meat clear', 'milk clear'], ...all(DOSE + ' WHERE d.given IS NOT NULL ORDER BY d.given, a.tag').map((d) => [d.given, d.tag, d.medicine_name, d.amount, d.batch, d.reason, d.who, d.meat_clear, d.milk_clear])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'doses_due', description: 'Doses due today or overdue', inputSchema: object({}), run: () => due().filter((d) => d.due <= today()).map(({ tag, pen, medicine_name, due: date, reason }) => ({ tag, pen, medicine: medicine_name, due: date, reason })) },
    { name: 'withdrawal_holds', description: 'Animals whose meat or milk is still in withdrawal', inputSchema: object({}), run: () => herd().filter((a) => a.hold.meat || a.hold.milk).map((a) => ({ tag: a.tag, meat_until: a.hold.meat, milk_until: a.hold.milk })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Dosebarn is running: http://localhost:${await build().listen()}`)
