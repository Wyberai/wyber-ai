// Petdiary: walks, meals and vet notes. Each pet's daily routine, ticked by
// whoever did it so nobody feeds the dog twice, medicines and vaccinations
// coming due, weight over time and a summary for the vet or sitter.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pets(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, food TEXT NOT NULL, vet TEXT NOT NULL, share TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS routine(id TEXT PRIMARY KEY, pet TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE, label TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS done(routine TEXT NOT NULL REFERENCES routine(id) ON DELETE CASCADE, date TEXT NOT NULL, who TEXT NOT NULL, time TEXT NOT NULL, PRIMARY KEY(routine, date));
CREATE TABLE IF NOT EXISTS dues(id TEXT PRIMARY KEY, pet TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE, label TEXT NOT NULL, due TEXT NOT NULL, every INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, pet TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE, date TEXT NOT NULL, note TEXT NOT NULL, grams INTEGER, who TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'petdiary', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3288), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Petdiary' }) })
  const { route, all, get, run, tx, now, limit } = app
  const { setting } = common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const clock = () => `${String(now().getHours()).padStart(2, '0')}:${String(now().getMinutes()).padStart(2, '0')}`
  const care = (pid, date) => all('SELECT * FROM routine WHERE pet=? ORDER BY at, rowid', pid).map((r) => { const d = get('SELECT who, time FROM done WHERE routine=? AND date=?', r.id, date); return { ...r, by: d?.who ?? null, time: d?.time ?? null, stage: d ? 'done' : date < today() || r.at < clock() ? 'missed' : 'due' } })
  const pet = (p) => ({ ...p, today: care(p.id, today()), dues: all('SELECT * FROM dues WHERE pet=? ORDER BY due', p.id).map((d) => ({ ...d, soon: d.due <= addDays(today(), 14), overdue: d.due < today() })), notes: all('SELECT * FROM notes WHERE pet=? ORDER BY date DESC, rowid DESC LIMIT 30', p.id), weights: all('SELECT date, grams FROM notes WHERE pet=? AND grams IS NOT NULL ORDER BY date DESC, rowid DESC LIMIT 8', p.id).reverse() })
  const pets = () => all('SELECT * FROM pets ORDER BY name').map(pet)
  const one = (pid) => { const p = get('SELECT * FROM pets WHERE id=?', String(pid)); must(p, 'Pet not found', 404); return p }
  // One tick per job per day: the second person is told who already did it.
  const tick = (rid, b, user) => tx(() => { const r = get('SELECT * FROM routine WHERE id=?', String(rid)); must(r, 'Not found', 404); const d = get('SELECT who, time FROM done WHERE routine=? AND date=?', r.id, today()); if (b.undo) return run('DELETE FROM done WHERE routine=? AND date=?', r.id, today()) && undefined; must(!d, `${d?.who} already did this at ${d?.time}`, 409); run('INSERT INTO done VALUES(?,?,?,?)', r.id, today(), user.name, clock()) })
  const given = (did) => tx(() => { const d = get('SELECT * FROM dues WHERE id=?', String(did)); must(d, 'Not found', 404); if (d.every) run('UPDATE dues SET due=? WHERE id=?', addDays(today(), d.every), d.id); else run('DELETE FROM dues WHERE id=?', d.id); run('INSERT INTO notes(id,pet,date,note,who) VALUES(?,?,?,?,?)', id(), d.pet, today(), `${d.label} done`, 'diary') })
  const addPet = (b) => tx(() => { const name = str(b.name, 'Name', 40); must(!get('SELECT 1 FROM pets WHERE name=?', name), 'Already there', 409); const pid = id(); run('INSERT INTO pets VALUES(?,?,?,?,?,?)', pid, name, str(b.kind, 'Kind', 30), text(b.food, 120), text(b.vet, 120), id() + id()); for (const [label, at] of /dog/i.test(b.kind) ? [['Breakfast', '08:00'], ['Morning walk', '09:00'], ['Evening walk', '18:00'], ['Dinner', '18:30']] : [['Breakfast', '08:00'], ['Dinner', '18:00']]) run('INSERT INTO routine VALUES(?,?,?,?)', id(), pid, label, at) })

  route('GET', '/api/home', 'staff', () => ({ today: today(), pets: pets() }))
  route('POST', '/api/pets', 'staff', ({ body }) => addPet(body))
  route('DELETE', '/api/pets/:id', 'owner', ({ params }) => { run('DELETE FROM pets WHERE id=?', one(params.id).id) })
  route('POST', '/api/pets/:id/routine', 'staff', ({ params, body }) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.at)), 'Time as HH:MM'); run('INSERT INTO routine VALUES(?,?,?,?)', id(), one(params.id).id, str(body.label, 'Job', 50), body.at) })
  route('DELETE', '/api/routine/:id', 'staff', ({ params }) => { must(run('DELETE FROM routine WHERE id=?', params.id).changes, 'Not found', 404) })
  route('POST', '/api/routine/:id/tick', 'staff', ({ params, body, user }) => tick(params.id, body, user))
  route('POST', '/api/pets/:id/dues', 'staff', ({ params, body }) => { run('INSERT INTO dues VALUES(?,?,?,?,?)', id(), one(params.id).id, str(body.label, 'What', 60), day(body.due), body.every ? int(body.every, 'Every how many days', 1, 1100) : 0) })
  route('POST', '/api/dues/:id/done', 'staff', ({ params }) => given(params.id))
  route('POST', '/api/pets/:id/notes', 'staff', ({ params, body, user }) => { const grams = body.kg ? int(Math.round(Number(body.kg) * 1000), 'Weight', 5, 1_000_000) : null; run('INSERT INTO notes VALUES(?,?,?,?,?,?)', id(), one(params.id).id, today(), grams ? text(body.note, 300) : str(body.note, 'Note', 300), grams, user.name) })
  // For a sitter: today's routine and how to feed. No history.
  route('GET', '/api/public/sitter/:token', 'anyone', ({ params, req }) => { limit('sit:' + req.socket.remoteAddress, 120); const p = get('SELECT * FROM pets WHERE share=?', params.token); must(p, 'Not found', 404); return { home: setting('home'), name: p.name, kind: p.kind, food: p.food, vet: p.vet, today: care(p.id, today()).map(({ label, at, stage, time }) => ({ label, at, stage, time })) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'pet_care_today', description: 'What is still to do for each pet today and anything due in two weeks', inputSchema: object({}), run: () => pets().map((p) => ({ pet: p.name, to_do: p.today.filter((r) => r.stage !== 'done').map((r) => ({ job: r.label, at: r.at, state: r.stage })), coming_due: p.dues.filter((d) => d.soon).map((d) => ({ what: d.label, due: d.due })) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Petdiary is running: http://localhost:${await build().listen()}`)
