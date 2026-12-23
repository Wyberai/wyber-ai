// Meterman: readings done street by street. Meters in walking order, type the
// number, catch ones that look wrong against past use before leaving the step,
// note no-access, and export the round.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS meters(id TEXT PRIMARY KEY, street TEXT NOT NULL, number TEXT NOT NULL, serial TEXT UNIQUE NOT NULL, where_ TEXT NOT NULL, pos INTEGER NOT NULL, digits INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY, name TEXT NOT NULL, opened TEXT NOT NULL, closed TEXT);
CREATE TABLE IF NOT EXISTS readings(round TEXT NOT NULL, meter TEXT NOT NULL, value INTEGER, state TEXT NOT NULL, flag TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', at TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY(round, meter));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'meterman', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3230), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Meterman', tolerance: '3' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['company', 'tolerance'] })
  const today = () => isoDay(now())
  const open = () => get('SELECT * FROM rounds WHERE closed IS NULL')
  const meter = (mid) => { const m = get('SELECT * FROM meters WHERE id=?', String(mid)); must(m, 'Meter not found', 404); return m }
  const past = (mid, except) => all("SELECT r.value, o.name FROM readings r JOIN rounds o ON o.id=r.round WHERE r.meter=? AND r.round<>? AND r.value IS NOT NULL ORDER BY o.rowid DESC LIMIT 6", mid, except ?? '')
  // Use since last time, compared with what this meter usually uses between rounds.
  const check = (m, value, round) => { const before = past(m.id, round); if (!before.length) return ''; const last = before[0].value; const used = value >= last ? value - last : value + 10 ** m.digits - last; if (value < last && used > 10 ** m.digits / 10) return 'lower than last time'; const gaps = before.slice(0, -1).map((b, i) => Math.max(0, b.value - before[i + 1].value)); if (!gaps.length) return ''; const usual = gaps.reduce((a, b) => a + b, 0) / gaps.length; if (usual > 0 && used > usual * Number(setting('tolerance'))) return 'much more than usual'; if (usual > 0 && used === 0) return 'no use at all'; return '' }
  const view = () => { const r = open(); const meters = all('SELECT * FROM meters ORDER BY street, pos').map((m) => { const done = r && get('SELECT * FROM readings WHERE round=? AND meter=?', r.id, m.id); return { ...m, last: past(m.id, r?.id)[0]?.value ?? null, value: done?.value ?? null, stage: done ? done.state : 'to read', flag: done?.flag ?? '', note: done?.note ?? '' } }); const streets = [...new Set(meters.map((m) => m.street))].map((name) => ({ name, total: meters.filter((m) => m.street === name).length, done: meters.filter((m) => m.street === name && m.stage !== 'to read').length })); return { round: r ?? null, meters, streets } }
  // A reading that looks wrong is only kept once the reader confirms it.
  const read = (mid, b, who) => tx(() => { const r = open(); must(r, 'No round is open', 409); const m = meter(mid); const value = int(b.value, 'Reading', 0, 10 ** m.digits - 1); const flag = check(m, value, r.id); must(!flag || b.sure === true, `Check it: ${flag}`, 409); run("INSERT INTO readings VALUES(?,?,?,'read',?,?,?,?) ON CONFLICT(round,meter) DO UPDATE SET value=excluded.value, state='read', flag=excluded.flag, note=excluded.note, at=excluded.at, who=excluded.who", r.id, m.id, value, flag, text(b.note, 120), now().toISOString(), who); return { flag } })
  const noAccess = (mid, b, who) => { const r = open(); must(r, 'No round is open', 409); run("INSERT INTO readings VALUES(?,?,NULL,'no access','',?,?,?) ON CONFLICT(round,meter) DO UPDATE SET value=NULL, state='no access', flag='', note=excluded.note, at=excluded.at, who=excluded.who", r.id, meter(mid).id, str(b.note, 'Why no access', 120), now().toISOString(), who) }
  const start = (b) => tx(() => { must(!open(), 'Close the open round first', 409); run('INSERT INTO rounds(id,name,opened) VALUES(?,?,?)', id(), str(b.name, 'Round name', 60), today()) })
  const close = (user) => tx(() => { const r = open(); must(r, 'No round is open', 409); run('UPDATE rounds SET closed=? WHERE id=?', today(), r.id); audit(user.name, `closed ${r.name}`); emit('round.closed', { name: r.name }) })

  route('GET', '/api/walk', 'staff', () => ({ ...view(), rounds: all('SELECT o.*, COUNT(r.meter) n FROM rounds o LEFT JOIN readings r ON r.round=o.id GROUP BY o.id ORDER BY o.rowid DESC LIMIT 12') }))
  route('POST', '/api/meters', 'staff', ({ body }) => { const street = str(body.street, 'Street', 60), serial = str(body.serial, 'Serial', 30).toUpperCase(); must(!get('SELECT 1 FROM meters WHERE serial=?', serial), 'That serial is already there', 409); run('INSERT INTO meters VALUES(?,?,?,?,?,?,?)', id(), street, str(body.number, 'House number', 20), serial, text(body.where, 80), get('SELECT COALESCE(MAX(pos),0)+1 n FROM meters WHERE street=?', street).n, int(body.digits || 5, 'Dials', 4, 8)) })
  route('POST', '/api/meters/:id/read', 'staff', ({ params, body, user }) => read(params.id, body, user.name))
  route('POST', '/api/meters/:id/noaccess', 'staff', ({ params, body, user }) => noAccess(params.id, body, user.name))
  route('POST', '/api/rounds', 'owner', ({ body }) => start(body))
  route('POST', '/api/rounds/close', 'owner', ({ user }) => close(user))
  route('GET', '/api/export/:id', 'staff', ({ params }) => ({ rows: [['street', 'number', 'serial', 'reading', 'state', 'flag', 'note', 'read at', 'by'], ...all('SELECT m.street, m.number, m.serial, r.value, r.state, r.flag, r.note, r.at, r.who FROM readings r JOIN meters m ON m.id=r.meter WHERE r.round=? ORDER BY m.street, m.pos', params.id).map((x) => [x.street, x.number, x.serial, x.value ?? '', x.state, x.flag, x.note, x.at, x.who])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'round_progress', description: 'How far the open meter round has got, street by street', inputSchema: object({}), run: () => { const v = view(); return { round: v.round?.name ?? null, streets: v.streets } } },
    { name: 'readings_to_check', description: 'Flagged readings and no-access meters in the open round', inputSchema: object({}), run: () => view().meters.filter((m) => m.flag || m.stage === 'no access').map(({ street, number, serial, value, flag, stage, note }) => ({ street, number, serial, value, why: flag || stage, note })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Meterman is running: http://localhost:${await build().listen()}`)
