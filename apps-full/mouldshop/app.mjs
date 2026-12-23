// Mouldshop: injection tooling. Shot counts per tool, service due by shots,
// presses that fit the tool, one tool per press, and a repair history.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS presses(name TEXT PRIMARY KEY, tonnage INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS moulds(code TEXT PRIMARY KEY, part TEXT NOT NULL, customer TEXT NOT NULL, cavities INTEGER NOT NULL, tonnage INTEGER NOT NULL, every INTEGER NOT NULL, life INTEGER NOT NULL, shots INTEGER NOT NULL DEFAULT 0, serviced INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT 'racked', press TEXT UNIQUE, rack TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, mould TEXT NOT NULL, press TEXT NOT NULL, date TEXT NOT NULL, shots INTEGER NOT NULL, good INTEGER NOT NULL, scrap INTEGER NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS log(id TEXT PRIMARY KEY, mould TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, what TEXT NOT NULL, shots INTEGER NOT NULL, who TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'mouldshop', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3095), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Castlegate Mouldings' }); if (process.env.SAMPLE !== 'off') for (const [n, t] of [['IM-80', 80], ['IM-160', 160], ['IM-250', 250]]) run('INSERT OR IGNORE INTO presses VALUES(?,?)', n, t) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['shop'] })
  const today = () => isoDay(now())

  const mould = (c) => { const x = get('SELECT * FROM moulds WHERE code=?', String(c).toUpperCase()); must(x, 'Tool not found', 404); return x }
  const shape = (m) => { const since = m.shots - m.serviced; return { ...m, since, toService: m.every - since, due: since >= m.every, lifeUsed: Math.round(m.shots / m.life * 100) } }
  const moulds = () => all('SELECT * FROM moulds ORDER BY code').map(shape)
  const note = (m, kind, what, who) => run('INSERT INTO log VALUES(?,?,?,?,?,?,?)', id(), m.code, today(), kind, what, m.shots, who)

  // A tool only goes on a free press big enough, and not when service is overdue.
  const mount = (code, press, user) => tx(() => { const m = shape(mould(code)); must(m.stage === 'racked', `It is ${m.stage}`, 409); must(!m.due, 'Service is due: it cannot run until serviced', 409); const p = get('SELECT * FROM presses WHERE name=?', String(press)); must(p, 'Choose a press'); must(p.tonnage >= m.tonnage, `Needs ${m.tonnage} t, ${p.name} is ${p.tonnage} t`, 409); must(!get('SELECT 1 FROM moulds WHERE press=?', p.name), `${p.name} already has a tool`, 409); run("UPDATE moulds SET stage='running', press=? WHERE code=?", p.name, m.code); note(m, 'mounted', 'on ' + p.name, user.name) })
  const record = (code, b, user) => tx(() => { const m = mould(code); must(m.stage === 'running', 'It is not on a press', 409); const shots = int(b.shots, 'Shots', 1, 100000), scrap = int(b.scrap ?? 0, 'Scrap parts', 0, 1e7); const parts = shots * m.cavities; must(scrap <= parts, 'More scrap than parts'); run('INSERT INTO runs VALUES(?,?,?,?,?,?,?,?)', id(), m.code, m.press, today(), shots, parts - scrap, scrap, user.name); run('UPDATE moulds SET shots=shots+? WHERE code=?', shots, m.code); const after = shape(mould(m.code)); if (after.due && !shape(m).due) emit('mould.service_due', { code: m.code, shots: after.shots }) })
  const pull = (code, b, user) => tx(() => { const m = mould(code); must(m.stage === 'running', 'It is not on a press', 409); const to = b.to === 'service' ? 'servicing' : 'racked'; run('UPDATE moulds SET stage=?, press=NULL WHERE code=?', to, m.code); note(m, 'removed', `${str(b.what, 'Condition or fault', 300)}`, user.name) })
  const toService = (code, b, user) => tx(() => { const m = mould(code); must(m.stage === 'racked', 'Take it off the press first', 409); run("UPDATE moulds SET stage='servicing' WHERE code=?", m.code); note(m, 'to service', str(b.what, 'What for', 300), user.name) })
  const serviced = (code, b, user) => tx(() => { const m = mould(code); must(m.stage === 'servicing', 'It is not in for service', 409); run("UPDATE moulds SET stage='racked', serviced=shots WHERE code=?", m.code); note(m, 'serviced', str(b.what, 'Work done', 1000), user.name) })
  const retire = (code, b, user) => tx(() => { const m = mould(code); must(m.stage !== 'running', 'Take it off the press first', 409); run("UPDATE moulds SET stage='retired' WHERE code=?", m.code); note(m, 'retired', str(b.what, 'Why', 300), user.name); audit(user.name, `retired ${m.code}`) })
  const scrapRate = () => all('SELECT mould, SUM(scrap) scrap, SUM(good+scrap) parts FROM runs GROUP BY mould').map((r) => ({ code: r.mould, rate: Math.round(r.scrap / r.parts * 1000) / 10 }))

  route('GET', '/api/floor', 'staff', () => ({ today: today(), presses: all('SELECT * FROM presses ORDER BY tonnage'), moulds: moulds(), scrap: scrapRate() }))
  route('GET', '/api/moulds/:code', 'staff', ({ params }) => { const m = shape(mould(params.code)); return { ...m, log: all('SELECT * FROM log WHERE mould=? ORDER BY rowid DESC', m.code), runs: all('SELECT * FROM runs WHERE mould=? ORDER BY rowid DESC LIMIT 20', m.code) } })
  route('POST', '/api/presses', 'owner', ({ body }) => { const name = str(body.name, 'Press', 20); must(!get('SELECT 1 FROM presses WHERE name=?', name), 'Already listed', 409); run('INSERT INTO presses VALUES(?,?)', name, int(body.tonnage, 'Tonnage', 5, 5000)) })
  route('POST', '/api/moulds', 'owner', ({ body }) => { const code = str(body.code, 'Tool code', 20).toUpperCase(); must(/^[A-Z0-9-]+$/.test(code), 'Letters, numbers and dashes'); must(!get('SELECT 1 FROM moulds WHERE code=?', code), 'That code is used', 409); const shots = int(body.shots ?? 0, 'Shots so far', 0, 1e9); run('INSERT INTO moulds(code,part,customer,cavities,tonnage,every,life,shots,serviced,rack) VALUES(?,?,?,?,?,?,?,?,?,?)', code, str(body.part, 'Part', 80), str(body.customer, 'Customer', 80), int(body.cavities, 'Cavities', 1, 256), int(body.tonnage, 'Tonnage needed', 5, 5000), int(body.every, 'Service every (shots)', 100, 1e8), int(body.life, 'Expected life (shots)', 1000, 1e9), shots, shots, str(body.rack, 'Rack position', 20)) })
  route('POST', '/api/moulds/:code/mount', 'staff', ({ params, body, user }) => mount(params.code, body.press, user))
  route('POST', '/api/moulds/:code/run', 'staff', ({ params, body, user }) => record(params.code, body, user))
  route('POST', '/api/moulds/:code/pull', 'staff', ({ params, body, user }) => pull(params.code, body, user))
  route('POST', '/api/moulds/:code/service', 'staff', ({ params, body, user }) => toService(params.code, body, user))
  route('POST', '/api/moulds/:code/serviced', 'staff', ({ params, body, user }) => serviced(params.code, body, user))
  route('POST', '/api/moulds/:code/retire', 'owner', ({ params, body, user }) => retire(params.code, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'tools_status', description: 'Each tool with stage, press, shots and shots left before service', inputSchema: object({}), run: () => moulds().map((m) => ({ code: m.code, part: m.part, stage: m.stage, press: m.press, shots: m.shots, toService: m.toService, lifeUsedPercent: m.lifeUsed })) },
    { name: 'scrap_rates', description: 'Scrap percentage per tool', inputSchema: object({}), run: () => scrapRate() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Mouldshop is running: http://localhost:${await build().listen()}`)
