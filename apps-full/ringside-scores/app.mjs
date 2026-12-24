// Ringside: score the fight round by round. A card of bouts, your own scorecard
// on the ten-point must system with knockdowns and deductions, and a room link
// so friends score the same fight and compare.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS bouts(id TEXT PRIMARY KEY, red TEXT NOT NULL, blue TEXT NOT NULL, rounds INTEGER NOT NULL, date TEXT NOT NULL, live INTEGER NOT NULL DEFAULT 0, over INTEGER NOT NULL DEFAULT 0, result TEXT NOT NULL DEFAULT '', token TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS scorers(id TEXT PRIMARY KEY, bout TEXT NOT NULL REFERENCES bouts(id) ON DELETE CASCADE, name TEXT NOT NULL, key TEXT NOT NULL, UNIQUE(bout, key));
CREATE TABLE IF NOT EXISTS scores(scorer TEXT NOT NULL REFERENCES scorers(id) ON DELETE CASCADE, round INTEGER NOT NULL, red INTEGER NOT NULL, blue INTEGER NOT NULL, PRIMARY KEY(scorer, round));
`
// Ten-point must: the round winner gets 10, the other 9, one less for each
// knockdown suffered, and points come off for fouls.
export function points({ winner, redDown = 0, blueDown = 0, redFoul = 0, blueFoul = 0 }) {
  let red = winner === 'blue' ? 9 : 10
  let blue = winner === 'red' ? 9 : 10
  red -= redDown + redFoul
  blue -= blueDown + blueFoul
  return { red: Math.max(6, red), blue: Math.max(6, blue) }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'ringside-scores', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3274), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Ringside' }) })
  const { route, all, get, run, tx, now, limit } = app
  const { setting } = common(app, { editable: ['club'] })
  const today = () => isoDay(now())
  const bout = (bid) => { const b = get('SELECT * FROM bouts WHERE id=?', String(bid)); must(b, 'Bout not found', 404); return b }
  const stage = (b) => (b.over ? 'scored' : b.live ? 'live' : 'upcoming')
  const cards = (b) => all('SELECT * FROM scorers WHERE bout=? ORDER BY rowid', b.id).map((s) => { const rounds = all('SELECT round, red, blue FROM scores WHERE scorer=? ORDER BY round', s.id); return { key: s.key, name: s.name, rounds, red: rounds.reduce((t, r) => t + r.red, 0), blue: rounds.reduce((t, r) => t + r.blue, 0) } })
  // The room's verdict counts each card as a judge. Nobody sees another card's
  // round before scoring it themselves, until the fight is over.
  const view = (b, key) => { const list = cards(b); const mine = list.find((c) => c.key === key) ?? null; const seen = new Set(mine?.rounds.map((r) => r.round) ?? []); const reds = list.filter((c) => c.red > c.blue).length, blues = list.filter((c) => c.blue > c.red).length; return { id: b.id, red: b.red, blue: b.blue, rounds: b.rounds, date: b.date, stage: stage(b), result: b.result, mine: mine && { rounds: mine.rounds, red: mine.red, blue: mine.blue, name: mine.name }, others: list.filter((c) => c.key !== key).map((c) => (b.over ? { name: c.name, red: c.red, blue: c.blue, rounds: c.rounds } : { name: c.name, rounds: c.rounds.filter((r) => seen.has(r.round)) })), verdict: b.over && list.length ? (reds > blues ? b.red : blues > reds ? b.blue : 'draw') : null } }
  const add = (b) => { const red = str(b.red, 'Red corner', 40), blue = str(b.blue, 'Blue corner', 40); run('INSERT INTO bouts(id,red,blue,rounds,date,token) VALUES(?,?,?,?,?,?)', id(), red, blue, int(b.rounds || 12, 'Rounds', 1, 15), b.date ? day(b.date) : today(), id() + id()) }
  const score = (b, key, name, body) => tx(() => { must(!b.over, 'The fight is over', 409); const round = int(body.round, 'Round', 1, b.rounds); let s = get('SELECT * FROM scorers WHERE bout=? AND key=?', b.id, key); if (!s) { must(get('SELECT COUNT(*) n FROM scorers WHERE bout=?', b.id).n < 50, 'The room is full', 409); s = { id: id() }; run('INSERT INTO scorers VALUES(?,?,?,?)', s.id, b.id, name, key) } must(round === 1 || get('SELECT 1 FROM scores WHERE scorer=? AND round=?', s.id, round - 1), `Score round ${round - 1} first`, 409); must(['red', 'blue', 'even'].includes(body.winner), 'Who won the round?'); const n = (v) => int(v || 0, 'Count', 0, 3); const p = points({ winner: body.winner, redDown: n(body.redDown), blueDown: n(body.blueDown), redFoul: n(body.redFoul), blueFoul: n(body.blueFoul) }); run('INSERT INTO scores VALUES(?,?,?,?) ON CONFLICT(scorer,round) DO UPDATE SET red=excluded.red, blue=excluded.blue', s.id, round, p.red, p.blue); run('UPDATE bouts SET live=1 WHERE id=?', b.id) })
  const bouts = () => all('SELECT * FROM bouts ORDER BY over, date DESC, rowid DESC')

  route('GET', '/api/card', 'staff', ({ user }) => ({ club: setting('club'), today: today(), bouts: bouts().map((b) => ({ ...view(b, 'u:' + user.id), token: b.token })) }))
  route('POST', '/api/bouts', 'staff', ({ body }) => add(body))
  route('POST', '/api/bouts/:id/score', 'staff', ({ params, body, user }) => score(bout(params.id), 'u:' + user.id, user.name, body))
  route('POST', '/api/bouts/:id/over', 'staff', ({ params, body }) => { const b = bout(params.id); run('UPDATE bouts SET over=1, result=? WHERE id=?', String(body.result ?? '').trim().slice(0, 80), b.id) })
  route('DELETE', '/api/bouts/:id', 'staff', ({ params }) => { run('DELETE FROM bouts WHERE id=?', bout(params.id).id) })
  const room = (token) => { const b = get('SELECT * FROM bouts WHERE token=?', token); must(b, 'Not found', 404); return b }
  const guest = (v) => { must(typeof v === 'string' && /^[a-z0-9]{12,40}$/.test(v), 'Bad device key'); return 'g:' + v }
  route('GET', '/api/public/room/:token', 'anyone', ({ params, query, req }) => { limit('room:' + req.socket.remoteAddress, 180); return view(room(params.token), guest(query.key)) })
  route('POST', '/api/public/room/:token', 'anyone', ({ params, body, req }) => { limit('roomw:' + req.socket.remoteAddress, 90); const key = guest(body.key); score(room(params.token), key, str(body.name, 'Your name', 30), body); return view(room(params.token), key) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'fight_scorecards', description: 'Bouts with each scorer’s totals and the room verdict once over', inputSchema: object({}), run: () => bouts().slice(0, 10).map((b) => ({ bout: `${b.red} v ${b.blue}`, date: b.date, stage: stage(b), result: b.result || null, cards: cards(b).map((c) => ({ scorer: c.name, red: c.red, blue: c.blue, rounds_scored: c.rounds.length })) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Ringside is running: http://localhost:${await build().listen()}`)
