// Pawsheet: a vet clinic. Owners and patients, visits with weight and notes,
// vaccine recalls, stock-linked treatments, appointments and a bill per visit.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS owners(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pets(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id), name TEXT NOT NULL, species TEXT NOT NULL, breed TEXT NOT NULL DEFAULT '', born TEXT, alert TEXT NOT NULL DEFAULT '', died TEXT);
CREATE TABLE IF NOT EXISTS treatments(id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, stock INTEGER, repeat_days INTEGER, per_kg REAL);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, pet_id TEXT NOT NULL REFERENCES pets(id), date TEXT NOT NULL, weight REAL, notes TEXT NOT NULL, vet TEXT NOT NULL, total INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS given(id TEXT PRIMARY KEY, visit_id TEXT NOT NULL REFERENCES visits(id), treatment_id TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, due TEXT);
CREATE TABLE IF NOT EXISTS slots(id TEXT PRIMARY KEY, pet_id TEXT NOT NULL REFERENCES pets(id), date TEXT NOT NULL, time TEXT NOT NULL, reason TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', UNIQUE(date, time, state));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pawsheet', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3026), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { clinic: 'Willow Vets', currency: 'USD', phone: '0100 000000' })
      if (process.env.SAMPLE !== 'off') for (const t of [['t1', 'Consultation', 4500, null, null, null], ['t2', 'Booster vaccine', 3800, 20, 365, null], ['t3', 'Rabies vaccine', 3200, 15, 1095, null], ['t4', 'Flea treatment', 1600, 40, 30, null], ['t5', 'Pain relief tablet', 90, 500, null, 0.1]]) run('INSERT OR IGNORE INTO treatments VALUES(?,?,?,?,?,?)', ...t)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['clinic', 'currency', 'phone'] })
  const today = () => isoDay(now())

  const pet = (pid) => { const p = get('SELECT p.*, o.name owner, o.phone, o.email, o.token FROM pets p JOIN owners o ON o.id=p.owner_id WHERE p.id=?', String(pid)); must(p, 'Patient not found', 404); return p }
  const visits = (pid) => all('SELECT * FROM visits WHERE pet_id=? ORDER BY date DESC, at DESC', pid).map((v) => ({ ...v, given: all('SELECT name, qty, price, due FROM given WHERE visit_id=?', v.id) }))
  // The next dose of each thing is the latest one recorded, so a repeat clears the reminder.
  const due = (where = '', ...a) => all(`SELECT v.pet_id petId, g.treatment_id, g.name, g.due, p.name pet, o.name owner, o.phone, o.email FROM given g JOIN visits v ON v.id=g.visit_id JOIN pets p ON p.id=v.pet_id JOIN owners o ON o.id=p.owner_id WHERE g.due IS NOT NULL AND p.died IS NULL ${where} AND g.rowid=(SELECT g2.rowid FROM given g2 JOIN visits v2 ON v2.id=g2.visit_id WHERE v2.pet_id=v.pet_id AND g2.treatment_id=g.treatment_id ORDER BY v2.date DESC, g2.rowid DESC LIMIT 1) ORDER BY g.due`, ...a).map((d) => ({ ...d, late: d.due < today() }))
  const patients = () => all('SELECT p.id, p.name, p.species, p.breed, p.alert, p.died, o.name owner, o.phone, (SELECT COALESCE(SUM(total-paid),0) FROM visits v JOIN pets x ON x.id=v.pet_id WHERE x.owner_id=o.id) owes FROM pets p JOIN owners o ON o.id=p.owner_id ORDER BY p.name')

  function register(b) {
    return tx(() => {
      const to = email(b.email)
      let o = get('SELECT * FROM owners WHERE email=?', to)
      if (!o) { o = { id: id() }; run('INSERT INTO owners VALUES(?,?,?,?,?)', o.id, id() + id(), str(b.owner, 'Owner', 120), str(b.phone, 'Phone', 40), to) }
      const born = b.born ? day(b.born) : null
      must(!born || born <= today(), 'Born in the future?')
      const pid = id()
      run('INSERT INTO pets(id,owner_id,name,species,breed,born,alert) VALUES(?,?,?,?,?,?,?)', pid, o.id, str(b.name, 'Pet name', 60), str(b.species, 'Species', 40), text(b.breed, 60), born, text(b.alert, 300))
      return { id: pid }
    })
  }
  function visit(pid, b, user) {
    return tx(() => {
      const p = pet(pid)
      must(!p.died, `${p.name} has died; the record is closed`, 409)
      const weight = b.weight === '' || b.weight == null ? null : Number(b.weight)
      must(weight === null || (weight > 0 && weight < 2000), 'Check the weight')
      const list = Array.isArray(b.items) ? b.items : []
      const vid = id()
      run('INSERT INTO visits(id,pet_id,date,weight,notes,vet,total,at) VALUES(?,?,?,?,?,?,0,?)', vid, p.id, today(), weight, str(b.notes, 'Notes', 4000), user.name, now().getTime())
      let total = 0
      for (const item of list) {
        const t = get('SELECT * FROM treatments WHERE id=?', String(item.treatmentId)), qty = int(item.qty ?? 1, 'Quantity', 1, 1000)
        must(t, 'Unknown treatment', 404)
        if (t.stock !== null) { must(t.stock >= qty, `Only ${t.stock} ${t.name} left`, 409); run('UPDATE treatments SET stock=stock-? WHERE id=?', qty, t.id) }
        // A dose limit by body weight stops a slip of the keyboard.
        if (t.per_kg) { must(weight, `Weigh ${p.name} before giving ${t.name}`); must(qty <= Math.ceil(weight * t.per_kg), `${t.name}: no more than ${Math.ceil(weight * t.per_kg)} for ${weight} kg`, 409) }
        run('INSERT INTO given VALUES(?,?,?,?,?,?,?)', id(), vid, t.id, t.name, qty, t.price, t.repeat_days ? addDays(today(), t.repeat_days) : null)
        total += t.price * qty
      }
      run('UPDATE visits SET total=? WHERE id=?', total, vid)
      run("UPDATE slots SET state='seen' WHERE pet_id=? AND date=? AND state='booked'", p.id, today())
      audit(user.name, `visit for ${p.name}`)
      return { id: vid, total }
    })
  }
  const book = (b) => tx(() => {
    const p = pet(b.petId)
    must(!p.died, 'That record is closed', 409)
    const date = day(b.date)
    must(date >= today(), 'Choose today or later')
    must(/^(0[89]|1[0-7]):(00|20|40)$/.test(b.time), 'Appointments are every 20 minutes from 08:00 to 17:40')
    must(!get("SELECT 1 FROM slots WHERE date=? AND time=? AND state='booked'", date, b.time), 'That time is taken', 409)
    run("DELETE FROM slots WHERE date=? AND time=? AND state='cancelled'", date, b.time)
    run('INSERT INTO slots(id,pet_id,date,time,reason) VALUES(?,?,?,?,?)', id(), p.id, date, b.time, str(b.reason, 'Reason', 200))
  })
  const remind = (user) => {
    const list = due('AND g.due<=?', addDays(today(), 30))
    for (const d of list) notify(d.email, `${d.pet}: ${d.name} due ${d.due}`, `Please call ${setting('clinic')} on ${setting('phone')}.`)
    audit(user.name, `sent ${list.length} reminders`)
    emit('recalls.sent', { count: list.length })
    return { count: list.length }
  }

  route('GET', '/api/patients', 'staff', patients)
  route('POST', '/api/patients', 'staff', ({ body }) => register(body))
  route('GET', '/api/patients/:id', 'staff', ({ params }) => { const p = pet(params.id); return { ...p, visits: visits(p.id), due: due('AND p.id=?', p.id) } })
  route('PATCH', '/api/patients/:id', 'staff', ({ params, body }) => { const p = pet(params.id); run('UPDATE pets SET alert=?, died=? WHERE id=?', text(body.alert ?? p.alert, 300), body.died ? day(body.died) : null, p.id) })
  route('POST', '/api/patients/:id/visits', 'staff', ({ params, body, user }) => { must(!user.viaKey, 'Clinical notes are written by clinic staff', 403); return visit(params.id, body, user) })
  route('POST', '/api/visits/:id/pay', 'staff', ({ params, body, user }) => tx(() => { const v = get('SELECT * FROM visits WHERE id=?', params.id); must(v, 'Visit not found', 404); const a = int(body.amount, 'Amount', 1, 1e9); must(a <= v.total - v.paid, 'That is more than is owed'); run('UPDATE visits SET paid=paid+? WHERE id=?', a, v.id); audit(user.name, 'payment taken') }))
  route('GET', '/api/slots', 'staff', ({ query }) => all("SELECT s.id, s.date, s.time, s.reason, s.state, s.pet_id petId, p.name pet, p.alert, o.name owner FROM slots s JOIN pets p ON p.id=s.pet_id JOIN owners o ON o.id=p.owner_id WHERE s.date=? AND s.state<>'cancelled' ORDER BY s.time", query.date ? day(query.date) : today()))
  route('POST', '/api/slots', 'staff', ({ body }) => book(body))
  route('DELETE', '/api/slots/:id', 'staff', ({ params }) => { const s = get("SELECT * FROM slots WHERE id=? AND state='booked'", params.id); must(s, 'Appointment not found', 404); run('DELETE FROM slots WHERE date=? AND time=? AND state=\'cancelled\'', s.date, s.time); run("UPDATE slots SET state='cancelled' WHERE id=?", s.id) })
  route('GET', '/api/recalls', 'staff', () => due('AND g.due<=?', addDays(today(), 30)))
  route('POST', '/api/recalls/send', 'owner', ({ user }) => remind(user))
  route('GET', '/api/treatments', 'staff', () => all('SELECT * FROM treatments ORDER BY name'))
  route('POST', '/api/treatments', 'owner', ({ body }) => { run('INSERT INTO treatments VALUES(?,?,?,?,?,?)', id(), str(body.name, 'Name', 120), int(body.price, 'Price', 0, 1e9), body.stock === '' || body.stock == null ? null : int(body.stock, 'Stock', 0, 1e6), body.repeatDays ? int(body.repeatDays, 'Repeat days', 1, 3650) : null, body.perKg ? Number(body.perKg) || null : null) })
  // A pet owner sees their animals and what is due, never the clinical notes.
  route('GET', '/api/public/owner/:token', 'anyone', ({ params, req }) => {
    limit('owner:' + req.socket.remoteAddress, 60)
    const o = get('SELECT * FROM owners WHERE token=?', params.token)
    must(o, 'That link does not work', 404)
    return { clinic: setting('clinic'), phone: setting('phone'), name: o.name, pets: all('SELECT id, name, species, born FROM pets WHERE owner_id=? AND died IS NULL', o.id).map((p) => ({ name: p.name, species: p.species, due: due('AND p.id=?', p.id).map((d) => ({ name: d.name, due: d.due, late: d.late })), visits: all('SELECT date FROM visits WHERE pet_id=? ORDER BY date DESC', p.id).map((v) => v.date), appointments: all("SELECT date, time, reason FROM slots WHERE pet_id=? AND state='booked' AND date>=? ORDER BY date", p.id, today()) })) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'patients', description: 'Patients with their owners', inputSchema: object({}), run: () => patients() },
    { name: 'due_recalls', description: 'Vaccines and treatments due within 30 days', inputSchema: object({}), run: () => due('AND g.due<=?', addDays(today(), 30)) },
    { name: 'book_appointment', description: 'Book a 20-minute appointment (date YYYY-MM-DD, time HH:MM)', inputSchema: object({ petId: s, date: s, time: s, reason: s }, ['petId', 'date', 'time', 'reason']), run: (a) => { book(a); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pawsheet is running: http://localhost:${await build().listen()}`)
