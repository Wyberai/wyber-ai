// Voteroom: decide as a group, quickly. A question, options anyone can suggest,
// a shortlist, a ranked vote counted by instant run-off, and one link per
// person so nobody votes twice.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, question TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'suggesting', winner TEXT, rounds TEXT NOT NULL DEFAULT '[]', made TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS options(id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE, label TEXT NOT NULL, by_ TEXT NOT NULL, listed INTEGER NOT NULL DEFAULT 0, UNIQUE(room, label));
CREATE TABLE IF NOT EXISTS voters(id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, ranking TEXT NOT NULL DEFAULT '[]', UNIQUE(room, name));
`
// Instant run-off: drop the last placed until one option has over half the
// ballots still counting. Ties for last drop the one suggested latest.
export function runoff(ids, ballots) {
  let live = [...ids]
  const rounds = []
  for (;;) {
    const tally = Object.fromEntries(live.map((x) => [x, 0]))
    let counted = 0
    for (const b of ballots) { const top = b.find((x) => live.includes(x)); if (top) { tally[top]++; counted++ } }
    rounds.push(tally)
    const leader = [...live].sort((a, b) => tally[b] - tally[a])[0]
    if (live.length === 1 || tally[leader] * 2 > counted) return { winner: counted ? leader : null, rounds }
    const low = Math.min(...live.map((x) => tally[x]))
    const out = [...live].reverse().find((x) => tally[x] === low)
    live = live.filter((x) => x !== out)
  }
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'voteroom', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3246), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { group: 'Voteroom' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['group'] })
  const one = (rid) => { const r = get('SELECT * FROM rooms WHERE id=?', String(rid)); must(r, 'Room not found', 404); return r }
  const opts = (rid) => all('SELECT id, label, by_, listed FROM options WHERE room=? ORDER BY rowid', rid)
  const view = (r) => { const voters = all('SELECT name, token, ranking FROM voters WHERE room=? ORDER BY name', r.id).map((v) => ({ name: v.name, token: v.token, voted: v.ranking !== '[]' })); const options = opts(r.id); const stage = { suggesting: 'proposed', voting: 'shortlisted', decided: 'chosen' }[r.state]; return { ...r, stage, rounds: JSON.parse(r.rounds), options, voters, winner_label: options.find((o) => o.id === r.winner)?.label ?? null } }
  const rooms = () => all('SELECT * FROM rooms ORDER BY rowid DESC LIMIT 20').map(view)
  const create = (b) => tx(() => { const i = id(); run('INSERT INTO rooms(id,question,made) VALUES(?,?,?)', i, str(b.question, 'Question', 120), isoDay(now())); const names = text(b.voters, 1000).split(/[\n,]/).map((x) => x.trim().slice(0, 40)).filter(Boolean); must(names.length >= 2 && names.length <= 60, 'Name between 2 and 60 voters'); must(new Set(names.map((n) => n.toLowerCase())).size === names.length, 'Two voters share a name'); for (const n of names) run('INSERT INTO voters(id,room,token,name) VALUES(?,?,?,?)', id(), i, id() + id(), n); return { id: i } })
  const suggest = (rid, label, by) => { const r = one(rid); must(r.state === 'suggesting', 'Suggestions are closed', 409); const l = str(label, 'Option', 80); must(!opts(r.id).some((o) => o.label.toLowerCase() === l.toLowerCase()), 'Already suggested', 409); must(opts(r.id).length < 30, 'That is plenty of options', 409); run('INSERT INTO options(id,room,label,by_) VALUES(?,?,?,?)', id(), r.id, l, by) }
  const open = (rid, b) => tx(() => { const r = one(rid); must(r.state === 'suggesting', 'Already voting', 409); const ids = Array.isArray(b.options) ? b.options.map(String) : []; const chosen = opts(r.id).filter((o) => ids.includes(o.id)); must(chosen.length >= 2 && chosen.length <= 8, 'Shortlist between 2 and 8'); for (const o of chosen) run('UPDATE options SET listed=1 WHERE id=?', o.id); run("UPDATE rooms SET state='voting' WHERE id=?", r.id) })
  const decide = (rid, user) => tx(() => { const r = one(rid); must(r.state === 'voting', 'Not voting', 409); const ballots = all('SELECT ranking FROM voters WHERE room=?', r.id).map((v) => JSON.parse(v.ranking)).filter((b) => b.length); must(ballots.length, 'Nobody has voted', 409); const { winner, rounds } = runoff(opts(r.id).filter((o) => o.listed).map((o) => o.id), ballots); run("UPDATE rooms SET state='decided', winner=?, rounds=? WHERE id=?", winner, JSON.stringify(rounds), r.id); audit(user, `closed the vote on ${r.question}`); emit('room.decided', { question: r.question }) })

  route('GET', '/api/rooms', 'staff', () => ({ rooms: rooms() }))
  route('POST', '/api/rooms', 'staff', ({ body }) => create(body))
  route('POST', '/api/rooms/:id/options', 'staff', ({ params, body, user }) => suggest(params.id, body.label, user.name))
  route('POST', '/api/rooms/:id/open', 'staff', ({ params, body }) => open(params.id, body))
  route('POST', '/api/rooms/:id/close', 'staff', ({ params, user }) => decide(params.id, user.name))
  route('DELETE', '/api/rooms/:id', 'owner', ({ params, user }) => { const r = one(params.id); run('DELETE FROM rooms WHERE id=?', r.id); audit(user.name, `deleted ${r.question}`) })

  // A voter's link shows their own ballot and, once decided, the result. Never
  // how anyone else voted.
  const voter = (token) => { const v = get('SELECT * FROM voters WHERE token=?', token); must(v, 'Not found', 404); return v }
  const ballot = (v) => { const r = view(one(v.room)); return { group: setting('group'), name: v.name, question: r.question, state: r.state, options: r.options.filter((o) => r.state === 'suggesting' || o.listed).map(({ id: oid, label }) => ({ id: oid, label })), ranking: JSON.parse(v.ranking), winner: r.winner_label, cast: r.voters.filter((x) => x.voted).length, of: r.voters.length } }
  route('GET', '/api/public/ballot/:token', 'anyone', ({ params, req }) => { limit('vote:' + req.socket.remoteAddress, 120); return ballot(voter(params.token)) })
  route('POST', '/api/public/ballot/:token/suggest', 'anyone', ({ params, body, req }) => { limit('votew:' + req.socket.remoteAddress, 30); const v = voter(params.token); suggest(v.room, body.label, v.name); return ballot(v) })
  route('POST', '/api/public/ballot/:token', 'anyone', ({ params, body, req }) => { limit('votew:' + req.socket.remoteAddress, 30); const v = voter(params.token); must(one(v.room).state === 'voting', 'Voting is not open', 409); const listed = opts(v.room).filter((o) => o.listed).map((o) => o.id); const ranking = Array.isArray(body.ranking) ? [...new Set(body.ranking.map(String))] : []; must(ranking.length && ranking.every((x) => listed.includes(x)), 'Rank at least one of the options'); run('UPDATE voters SET ranking=? WHERE id=?', JSON.stringify(ranking), v.id); return ballot(voter(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_questions', description: 'Questions not yet decided, with turnout', inputSchema: object({}), run: () => rooms().filter((r) => r.state !== 'decided').map((r) => ({ question: r.question, stage: r.stage, options: r.options.map((o) => o.label), voted: r.voters.filter((v) => v.voted).length, of: r.voters.length })) },
    { name: 'decisions', description: 'What the group has decided', inputSchema: object({}), run: () => rooms().filter((r) => r.state === 'decided').map((r) => ({ question: r.question, chosen: r.winner_label, date: r.made })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Voteroom is running: http://localhost:${await build().listen()}`)
