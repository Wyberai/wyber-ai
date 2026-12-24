// Labline: a test lab. Samples with chain of custody, tests with specification
// limits, results checked by a second person, and a signed certificate.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS methods(code TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, low REAL, high REAL, days INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS samples(n INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE NOT NULL, client TEXT NOT NULL, email TEXT NOT NULL, description TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'received', location TEXT NOT NULL, received TEXT NOT NULL, due TEXT NOT NULL, reported TEXT, seal TEXT);
CREATE TABLE IF NOT EXISTS tests(id TEXT PRIMARY KEY, sample INTEGER NOT NULL REFERENCES samples(n), method TEXT NOT NULL, unit TEXT NOT NULL, low REAL, high REAL, result REAL, analyst_id TEXT, analyst TEXT, reviewer TEXT, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS custody(id TEXT PRIMARY KEY, sample INTEGER NOT NULL REFERENCES samples(n), what TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
const verdict = (t) => (t.result == null ? null : (t.low != null && t.result < t.low) || (t.high != null && t.result > t.high) ? 'fail' : 'pass')
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'labline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3053), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { lab: 'Aster Analytical' })
      if (process.env.SAMPLE !== 'off') for (const m of [['PH', 'pH', 'pH', 6.5, 9.5, 2], ['NO3', 'Nitrate', 'mg/L', null, 50, 3], ['ECOLI', 'E. coli', 'cfu/100ml', null, 0, 3], ['TURB', 'Turbidity', 'NTU', null, 4, 2]]) run('INSERT OR IGNORE INTO methods VALUES(?,?,?,?,?,?)', ...m)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['lab'] })
  const today = () => isoDay(now())

  const sample = (n) => { const s = get('SELECT * FROM samples WHERE n=?', Number(n)); must(s, 'Sample not found', 404); return s }
  const testsOf = (n) => all('SELECT t.*, m.name FROM tests t JOIN methods m ON m.code=t.method WHERE sample=? ORDER BY t.rowid', n).map((t) => ({ ...t, verdict: verdict(t) }))
  const chain = (n, what, who) => run('INSERT INTO custody VALUES(?,?,?,?,?)', id(), n, what, who, now().getTime())
  const receive = (b, user) => tx(() => {
    const codes = [...new Set((Array.isArray(b.methods) ? b.methods : String(b.methods ?? '').split(',')).map((x) => String(x).trim().toUpperCase()).filter(Boolean))]
    must(codes.length, 'Choose at least one test')
    const methods = codes.map((c) => { const m = get('SELECT * FROM methods WHERE code=?', c); must(m, `Unknown test ${c}`); return m })
    const year = today().slice(2, 4)
    const ref = `S${year}-${String(get('SELECT COUNT(*) n FROM samples WHERE ref LIKE ?', `S${year}-%`).n + 1).padStart(5, '0')}`
    const where = str(b.location, 'Where it is stored', 80)
    const n = Number(run('INSERT INTO samples(ref,client,email,description,location,received,due) VALUES(?,?,?,?,?,?,?)', ref, str(b.client, 'Client', 120), email(b.email), str(b.description, 'What the sample is', 300), where, today(), addDays(today(), Math.max(...methods.map((m) => m.days)))).lastInsertRowid)
    for (const m of methods) run('INSERT INTO tests(id,sample,method,unit,low,high) VALUES(?,?,?,?,?,?)', id(), n, m.code, m.unit, m.low, m.high)
    chain(n, `Received, placed in ${where}`, user.name)
    return { number: n, ref }
  })
  const move = (n, location, user) => tx(() => { const s = sample(n); const where = str(location, 'Where to', 80); run('UPDATE samples SET location=? WHERE n=?', where, s.n); chain(s.n, `Moved from ${s.location} to ${where}`, user.name) })
  const enter = (tid, b, user) => tx(() => {
    const t = get('SELECT * FROM tests WHERE id=?', String(tid))
    must(t, 'Test not found', 404)
    const s = sample(t.sample)
    must(s.stage !== 'reported', 'The certificate has been issued', 409)
    const value = Number(b.result)
    must(b.result !== '' && b.result != null && Number.isFinite(value), 'Result must be a number')
    // A changed result loses its review, and the old figure stays on the record.
    if (t.result != null && t.result !== value) { const why = str(b.note, 'Say why the result changed', 500); chain(s.n, `${t.method} changed from ${t.result} to ${value}: ${why}`, user.name) }
    else chain(s.n, `${t.method} result ${value}`, user.name)
    run('UPDATE tests SET result=?, analyst_id=?, analyst=?, reviewer=NULL, note=? WHERE id=?', value, user.id, user.name, text(b.note, 500), t.id)
    run("UPDATE samples SET stage='running' WHERE n=?", s.n)
  })
  const review = (tid, user) => tx(() => {
    const t = get('SELECT * FROM tests WHERE id=?', String(tid))
    must(t, 'Test not found', 404)
    must(t.result != null && !t.reviewer, 'Nothing to check', 409)
    must(t.analyst_id !== user.id, 'A second person must check a result', 403)
    must(!user.viaKey, 'A person checks results', 403)
    run('UPDATE tests SET reviewer=? WHERE id=?', user.name, t.id)
    chain(t.sample, `${t.method} checked`, user.name)
  })
  // The seal covers every figure on the certificate, so any later edit shows.
  const sealOf = (s, tests) => createHash('sha256').update(JSON.stringify([s.ref, s.client, s.description, s.received, tests.map((t) => [t.method, t.result, t.unit, t.low, t.high, t.analyst, t.reviewer])])).digest('hex').slice(0, 20)
  const issue = (n, user) => tx(() => {
    const s = sample(n)
    must(s.stage !== 'reported', 'Already issued', 409)
    const tests = testsOf(s.n)
    const open = tests.filter((t) => !t.reviewer).map((t) => t.method)
    must(!open.length, 'Not yet checked: ' + open.join(', '), 409)
    const seal = sealOf(s, tests)
    run("UPDATE samples SET stage='reported', reported=?, seal=? WHERE n=?", today(), seal, s.n)
    chain(s.n, 'Certificate issued', user.name)
    audit(user.name, `issued ${s.ref}`)
    notify(s.email, `Results for ${s.ref}`, `Certificate: /?certificate=${seal}`)
    emit('certificate.issued', { ref: s.ref, failed: tests.filter((t) => t.verdict === 'fail').length })
  })
  const shape = (s) => { const t = testsOf(s.n); return { ...s, tests: t.length, entered: t.filter((x) => x.result != null).length, checked: t.filter((x) => x.reviewer).length, failed: t.filter((x) => x.verdict === 'fail').length, late: s.stage !== 'reported' && s.due < today() } }
  const samples = () => all("SELECT * FROM samples ORDER BY stage='reported', due, n").map(shape)
  const full = (n) => { const s = sample(n); return { ...shape(s), items: testsOf(s.n), custody: all('SELECT what, who, at FROM custody WHERE sample=? ORDER BY at, rowid', s.n) } }

  route('GET', '/api/samples', 'staff', samples)
  route('GET', '/api/samples/:n', 'staff', ({ params }) => full(params.n))
  route('POST', '/api/samples', 'staff', ({ body, user }) => receive(body, user))
  route('POST', '/api/samples/:n/move', 'staff', ({ params, body, user }) => move(params.n, body.location, user))
  route('POST', '/api/tests/:id/result', 'staff', ({ params, body, user }) => enter(params.id, body, user))
  route('POST', '/api/tests/:id/check', 'staff', ({ params, user }) => review(params.id, user))
  route('POST', '/api/samples/:n/issue', 'owner', ({ params, user }) => issue(params.n, user))
  route('GET', '/api/methods', 'staff', () => all('SELECT * FROM methods ORDER BY code'))
  route('POST', '/api/methods', 'owner', ({ body }) => {
    const code = str(body.code, 'Code', 10).toUpperCase()
    const num = (v) => (v === '' || v == null ? null : Number(v))
    const low = num(body.low), high = num(body.high)
    must([low, high].every((v) => v === null || Number.isFinite(v)), 'Limits must be numbers')
    must(low === null || high === null || high >= low, 'The upper limit is below the lower one')
    must(!get('SELECT 1 FROM methods WHERE code=?', code), 'That code exists', 409)
    run('INSERT INTO methods VALUES(?,?,?,?,?,?)', code, str(body.name, 'Name', 100), str(body.unit, 'Unit', 20), low, high, int(body.days, 'Days to turn round', 1, 90))
  })
  route('GET', '/api/public/certificate/:seal', 'anyone', ({ params }) => {
    const s = get("SELECT * FROM samples WHERE seal=? AND stage='reported'", params.seal)
    must(s, 'No certificate has that seal', 404)
    const tests = testsOf(s.n)
    return { lab: setting('lab'), ref: s.ref, client: s.client, description: s.description, received: s.received, reported: s.reported, seal: s.seal, intact: sealOf(s, tests) === s.seal, tests: tests.map((t) => ({ name: t.name, result: t.result, unit: t.unit, low: t.low, high: t.high, verdict: t.verdict, analyst: t.analyst, reviewer: t.reviewer })) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'samples', description: 'Samples with stage, due date, results entered and failures', inputSchema: object({}), run: () => samples().map(({ email: e, seal, ...s }) => s) },
    { name: 'sample', description: 'One sample with its tests and chain of custody', inputSchema: object({ number: { type: 'integer' } }, ['number']), run: (a) => { const { email: e, seal, ...s } = full(a.number); return s } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Labline is running: http://localhost:${await build().listen()}`)
