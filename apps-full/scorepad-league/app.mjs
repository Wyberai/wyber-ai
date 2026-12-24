// Scorepad League: teams, a generated round robin, results entered and confirmed,
// a table with tie breaks, discipline points and a two-round play-off.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS teams(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, captain TEXT NOT NULL, colour TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, stage TEXT NOT NULL, round INTEGER NOT NULL, date TEXT NOT NULL, home TEXT NOT NULL REFERENCES teams(id), away TEXT NOT NULL REFERENCES teams(id), hs INTEGER, away_s INTEGER, reported TEXT, confirmed INTEGER NOT NULL DEFAULT 0, disputed TEXT);
CREATE TABLE IF NOT EXISTS cards(id TEXT PRIMARY KEY, match TEXT NOT NULL REFERENCES matches(id), team TEXT NOT NULL, player TEXT NOT NULL, colour TEXT NOT NULL);
`
// Circle method: every pair meets once; an odd number of teams gives a bye each round.
export function roundRobin(ids) {
  const list = ids.length % 2 ? [...ids, null] : [...ids]
  const rounds = []
  for (let r = 0; r < list.length - 1; r++) {
    const pairs = []
    for (let i = 0; i < list.length / 2; i++) { const a = list[i], b = list[list.length - 1 - i]; if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]) }
    rounds.push(pairs)
    list.splice(1, 0, list.pop())
  }
  return rounds
}
export function standings(teams, matches, pts = { win: 3, draw: 1 }) {
  const t = new Map(teams.map((x) => [x.id, { id: x.id, name: x.name, colour: x.colour, played: 0, won: 0, drawn: 0, lost: 0, for: 0, against: 0, points: 0 }]))
  for (const m of matches.filter((x) => x.confirmed && x.stage === 'league')) {
    const h = t.get(m.home), a = t.get(m.away)
    h.played++; a.played++; h.for += m.hs; h.against += m.away_s; a.for += m.away_s; a.against += m.hs
    if (m.hs === m.away_s) { h.drawn++; a.drawn++; h.points += pts.draw; a.points += pts.draw }
    else { const [w, l] = m.hs > m.away_s ? [h, a] : [a, h]; w.won++; l.lost++; w.points += pts.win }
  }
  return [...t.values()].sort((a, b) => b.points - a.points || (b.for - b.against) - (a.for - a.against) || b.for - a.for || a.name.localeCompare(b.name))
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'scorepad-league', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3071), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { league: 'Riverside Five-a-side', win: '3', draw: '1' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['league', 'win', 'draw'] })
  const today = () => isoDay(now())

  const match = (m) => { const x = get('SELECT * FROM matches WHERE id=?', String(m)); must(x, 'Match not found', 404); return x }
  const teams = () => all('SELECT * FROM teams ORDER BY name')
  const table = () => standings(teams(), all('SELECT * FROM matches'), { win: Number(setting('win')), draw: Number(setting('draw')) })
  const fixtures = () => all('SELECT m.*, h.name homeName, a.name awayName FROM matches m JOIN teams h ON h.id=m.home JOIN teams a ON a.id=m.away ORDER BY m.date, m.rowid')
  const discipline = () => all("SELECT player, t.name team, SUM(c.colour='yellow') yellow, SUM(c.colour='red') red, SUM(CASE c.colour WHEN 'red' THEN 3 ELSE 1 END) points FROM cards c JOIN teams t ON t.id=c.team GROUP BY player, c.team ORDER BY points DESC, player")
  const champion = () => { const f = get("SELECT * FROM matches WHERE stage='final' AND confirmed=1"); return f ? get('SELECT name FROM teams WHERE id=?', f.hs > f.away_s ? f.home : f.away).name : null }
  const overview = () => ({ today: today(), table: table(), fixtures: fixtures(), discipline: discipline(), champion: champion(), teams: teams().length })

  const generate = (b, user) => tx(() => {
    must(!get('SELECT 1 FROM matches'), 'Fixtures already exist', 409)
    const list = teams(); must(list.length >= 3, 'Register at least three teams', 409)
    const start = day(b.start); must(start >= today(), 'Start from today')
    const gap = int(b.days ?? 7, 'Days between rounds', 1, 60)
    roundRobin(list.map((t) => t.id)).forEach((pairs, r) => pairs.forEach(([h, a]) => run("INSERT INTO matches(id,stage,round,date,home,away) VALUES(?,'league',?,?,?,?)", id(), r + 1, addDays(start, r * gap), h, a)))
    audit(user.name, 'drew up the fixtures'); emit('fixtures.published', {})
  })
  const score = (b) => ({ hs: int(b.home, 'Home score', 0, 200), as: int(b.away, 'Away score', 0, 200) })
  const record = (m, s, by, confirmed) => { run('UPDATE matches SET hs=?, away_s=?, reported=?, confirmed=?, disputed=NULL WHERE id=?', s.hs, s.as, by, confirmed, m.id); if (confirmed) emit('result.confirmed', { match: m.id, home: s.hs, away: s.as }) }
  const official = (mid, b, user) => tx(() => { const m = match(mid); must(m.date <= today(), 'It has not been played', 409); const s = score(b); must(m.stage === 'league' || s.hs !== s.as, 'A play-off needs a winner'); record(m, s, user.name, 1); audit(user.name, `result ${s.hs}-${s.as}`) })
  // One captain reports, the other confirms or disputes.
  const captain = (team, b) => tx(() => {
    const m = match(b.match); must(m.home === team.id || m.away === team.id, 'Not your match', 404)
    must(!m.confirmed, 'That result is final', 409); must(m.date <= today(), 'It has not been played', 409)
    if (b.action === 'report') { must(!m.reported, 'Already reported', 409); const s = score(b); must(m.stage === 'league' || s.hs !== s.as, 'A play-off needs a winner'); record(m, s, team.id, 0) }
    else { must(m.reported && m.reported !== team.id, 'Waiting for the other captain', 409); if (b.action === 'confirm') record(m, { hs: m.hs, as: m.away_s }, m.reported, 1); else { must(b.action === 'dispute', 'Unknown action'); run('UPDATE matches SET disputed=? WHERE id=?', str(b.reason, 'What is wrong', 300), m.id) } }
  })
  const playoff = (b, user) => tx(() => {
    const league = all("SELECT * FROM matches WHERE stage='league'")
    must(league.length && league.every((m) => m.confirmed), 'Finish the league first', 409)
    const date = day(b.date); must(date >= today(), 'Choose a date from today')
    const add = (stage, h, a) => run('INSERT INTO matches(id,stage,round,date,home,away) VALUES(?,?,99,?,?,?)', id(), stage, date, h, a)
    const semis = all("SELECT * FROM matches WHERE stage='semi'")
    if (!semis.length) { const t = table(); must(t.length >= 4, 'A play-off needs four teams', 409); add('semi', t[0].id, t[3].id); add('semi', t[1].id, t[2].id) }
    else { must(semis.every((m) => m.confirmed), 'Both semi-finals first', 409); must(!get("SELECT 1 FROM matches WHERE stage='final'"), 'The final is set', 409); const w = semis.map((m) => (m.hs > m.away_s ? m.home : m.away)); add('final', w[0], w[1]) }
    audit(user.name, semis.length ? 'set the final' : 'set the semi-finals')
  })

  route('GET', '/api/league', 'staff', overview)
  route('GET', '/api/teams', 'staff', teams)
  route('POST', '/api/teams', 'staff', ({ body }) => { must(!get('SELECT 1 FROM matches'), 'Fixtures are already drawn', 409); const name = str(body.name, 'Team', 60); must(!get('SELECT 1 FROM teams WHERE lower(name)=lower(?)', name), 'That name is taken', 409); const colour = String(body.colour ?? '#888888'); must(/^#[0-9a-f]{6}$/i.test(colour), 'Pick a colour'); run('INSERT INTO teams VALUES(?,?,?,?,?)', id(), id() + id(), name, str(body.captain, 'Captain', 80), colour) })
  route('POST', '/api/fixtures', 'owner', ({ body, user }) => generate(body, user))
  route('POST', '/api/playoff', 'owner', ({ body, user }) => playoff(body, user))
  route('POST', '/api/matches/:id/result', 'staff', ({ params, body, user }) => official(params.id, body, user))
  route('POST', '/api/matches/:id/move', 'owner', ({ params, body, user }) => { const m = match(params.id); must(!m.confirmed, 'Already played', 409); run('UPDATE matches SET date=? WHERE id=?', day(body.date), m.id); audit(user.name, 'moved a match') })
  route('POST', '/api/matches/:id/card', 'staff', ({ params, body }) => { const m = match(params.id); must([m.home, m.away].includes(body.team), 'That team did not play'); must(['yellow', 'red'].includes(body.colour), 'Yellow or red'); run('INSERT INTO cards VALUES(?,?,?,?,?)', id(), m.id, body.team, str(body.player, 'Player', 80), body.colour) })

  route('GET', '/api/public/league', 'anyone', () => { const o = overview(); return { league: setting('league'), today: o.today, champion: o.champion, table: o.table, fixtures: o.fixtures.map((m) => ({ stage: m.stage, round: m.round, date: m.date, homeName: m.homeName, awayName: m.awayName, hs: m.confirmed ? m.hs : null, away_s: m.confirmed ? m.away_s : null })) } })
  const byToken = (t) => { const x = get('SELECT * FROM teams WHERE token=?', t); must(x, 'That link does not work', 404); return x }
  const mine = (team) => ({ league: setting('league'), today: today(), id: team.id, name: team.name, matches: fixtures().filter((m) => m.home === team.id || m.away === team.id) })
  route('GET', '/api/public/team/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/team/:token', 'anyone', ({ params, body, req }) => { limit('team:' + req.socket.remoteAddress, 30); const t = byToken(params.token); captain(t, body); return mine(t) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'league_table', description: 'Current standings', inputSchema: object({}), run: () => table() },
    { name: 'fixtures', description: 'All fixtures and results', inputSchema: object({}), run: () => fixtures().map((m) => ({ date: m.date, stage: m.stage, home: m.homeName, away: m.awayName, score: m.confirmed ? `${m.hs}-${m.away_s}` : null, disputed: m.disputed })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Scorepad League is running: http://localhost:${await build().listen()}`)
