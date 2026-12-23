// Scoutline: scouting. Players, match reports scored against the same measures,
// a shortlist with stages, trial decisions that need evidence, and comparisons.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, name TEXT NOT NULL, born INTEGER NOT NULL, position TEXT NOT NULL, team TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'spotted', consent TEXT, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(id), date TEXT NOT NULL, match TEXT NOT NULL, technique INTEGER NOT NULL, pace INTEGER NOT NULL, reading INTEGER NOT NULL, attitude INTEGER NOT NULL, verdict TEXT NOT NULL, words TEXT NOT NULL, who TEXT NOT NULL);
`
export const MEASURES = ['technique', 'pace', 'reading', 'attitude']
export const averages = (reports) => Object.fromEntries(MEASURES.map((m) => [m, reports.length ? Math.round(reports.reduce((a, r) => a + r[m], 0) / reports.length * 10) / 10 : 0]))
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'scoutline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3083), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { club: 'Ashford Town FC', minReports: '2' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['club', 'minReports'] })
  const today = () => isoDay(now())
  const year = () => Number(today().slice(0, 4))

  const player = (p) => { const x = get('SELECT * FROM players WHERE id=?', String(p)); must(x, 'Player not found', 404); return x }
  const reportsOf = (p) => all('SELECT * FROM reports WHERE player=? ORDER BY date DESC, rowid DESC', p)
  const shape = (p) => { const r = reportsOf(p.id); const avg = averages(r); const scouts = new Set(r.map((x) => x.who)).size; return { ...p, age: year() - p.born, minor: year() - p.born < 18, reports: r.length, scouts, average: avg, overall: r.length ? Math.round(MEASURES.reduce((a, m) => a + avg[m], 0) / MEASURES.length * 10) / 10 : null, lastSeen: r[0]?.date ?? null } }
  const players = () => all('SELECT * FROM players ORDER BY name').map(shape)

  const report = (pid, b, user) => tx(() => { const p = player(pid), date = day(b.date); must(date <= today(), 'That match has not happened'); must(['follow', 'trial', 'leave'].includes(b.verdict), 'Follow, trial or leave'); const scores = MEASURES.map((m) => int(b[m], m[0].toUpperCase() + m.slice(1), 1, 10)); run('INSERT INTO reports VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), p.id, date, str(b.match, 'Match', 160), ...scores, b.verdict, str(b.words, 'What you saw', 2000), user.name); if (p.stage === 'spotted') run("UPDATE players SET stage='following' WHERE id=?", p.id) })
  // A trial needs enough independent looks, and a parent's consent for a child.
  const stage = (pid, to, b, user) => tx(() => {
    const p = shape(player(pid)), path = { spotted: ['following', 'released'], following: ['trial', 'released'], trial: ['signed', 'released', 'following'], released: ['following'] }
    must(path[p.stage]?.includes(to), `Cannot go from ${p.stage} to ${to}`, 409)
    if (to === 'trial') { const need = Number(setting('minReports')); must(p.reports >= need, `Needs ${need} reports before a trial`, 409) }
    if (['trial', 'signed'].includes(to) && p.minor) { const consent = p.consent || text(b.consent, 200); must(consent, 'Record the parent or guardian’s consent first', 409); run('UPDATE players SET consent=? WHERE id=?', consent, p.id) }
    run('UPDATE players SET stage=?, note=? WHERE id=?', to, text(b.note, 500), p.id); audit(user.name, `${p.name}: ${to}`); if (to === 'signed') emit('player.signed', { name: p.name })
  })

  route('GET', '/api/players', 'staff', () => ({ today: today(), players: players() }))
  route('GET', '/api/players/:id', 'staff', ({ params }) => ({ ...shape(player(params.id)), history: reportsOf(params.id) }))
  route('POST', '/api/players', 'staff', ({ body }) => { const name = str(body.name, 'Name', 80), born = int(body.born, 'Year of birth', year() - 60, year() - 5); must(!get('SELECT 1 FROM players WHERE lower(name)=lower(?) AND born=?', name, born), 'Already on file', 409); const pid = id(); run('INSERT INTO players(id,name,born,position,team) VALUES(?,?,?,?,?)', pid, name, born, str(body.position, 'Position', 30), text(body.team, 80)); return { id: pid } })
  route('POST', '/api/players/:id/reports', 'staff', ({ params, body, user }) => report(params.id, body, user))
  route('POST', '/api/players/:id/stage', 'owner', ({ params, body, user }) => stage(params.id, body.stage, body, user))
  // Removing a player erases the record, for when consent is withdrawn.
  route('POST', '/api/players/:id/erase', 'owner', ({ params, user }) => tx(() => { const p = player(params.id); run('DELETE FROM reports WHERE player=?', p.id); run('DELETE FROM players WHERE id=?', p.id); audit(user.name, 'erased a player record') }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'shortlist', description: 'Players with stage, average score and number of reports', inputSchema: object({ position: s }), run: (a) => players().filter((p) => !a.position || p.position.toLowerCase() === String(a.position).toLowerCase()).sort((x, y) => (y.overall ?? 0) - (x.overall ?? 0)).map((p) => ({ name: p.name, age: p.age, position: p.position, stage: p.stage, overall: p.overall, reports: p.reports })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Scoutline is running: http://localhost:${await build().listen()}`)
