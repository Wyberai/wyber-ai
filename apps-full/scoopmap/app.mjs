// Scoopmap: ice cream you have tried. Parlours and the flavours at each, a wish
// list, the queue you are standing in, scores when you have tasted, and the
// best scoop near the top. Shared with whoever you eat it with.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS parlours(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, town TEXT NOT NULL, season TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS scoops(id TEXT PRIMARY KEY, parlour TEXT NOT NULL REFERENCES parlours(id), flavour TEXT NOT NULL, added_by TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'wanted', UNIQUE(parlour, flavour));
CREATE TABLE IF NOT EXISTS tastes(scoop TEXT NOT NULL, person TEXT NOT NULL, date TEXT NOT NULL, score INTEGER NOT NULL, words TEXT NOT NULL DEFAULT '', PRIMARY KEY(scoop, person));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'scoopmap', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3239), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { club: 'Scoopmap' }) })
  const { route, all, get, run, tx, now } = app
  common(app, { editable: ['club'], onRemove: (pid) => run('DELETE FROM tastes WHERE person=?', pid) })
  const today = () => isoDay(now())
  const scoop = (sid) => { const s = get('SELECT * FROM scoops WHERE id=?', String(sid)); must(s, 'Scoop not found', 404); return s }
  const scoops = () => all('SELECT s.*, p.name parlour_name, p.town FROM scoops s JOIN parlours p ON p.id=s.parlour ORDER BY s.rowid DESC').map((s) => { const tastes = all('SELECT t.date, t.score, t.words, t.person, u.name FROM tastes t JOIN users u ON u.id=t.person WHERE t.scoop=?', s.id); return { ...s, tastes, score: tastes.length ? Math.round((tastes.reduce((a, t) => a + t.score, 0) / tastes.length) * 10) / 10 : null, stage: s.state } })
  const want = (b, who) => tx(() => { const p = get('SELECT * FROM parlours WHERE id=?', String(b.parlour)); must(p, 'Which parlour?', 404); const flavour = str(b.flavour, 'Flavour', 60).toLowerCase(); must(!get('SELECT 1 FROM scoops WHERE parlour=? AND flavour=?', p.id, flavour), 'Already on the list', 409); run('INSERT INTO scoops(id,parlour,flavour,added_by) VALUES(?,?,?,?)', id(), p.id, flavour, who) })
  // Only one scoop can be queued for at a time, per parlour visit.
  const queue = (sid) => { const s = scoop(sid); must(s.state !== 'queued', 'Already in the queue', 409); run("UPDATE scoops SET state='queued' WHERE id=?", s.id) }
  const taste = (sid, b, user) => tx(() => { const s = scoop(sid); run('INSERT INTO tastes VALUES(?,?,?,?,?) ON CONFLICT(scoop,person) DO UPDATE SET date=excluded.date, score=excluded.score, words=excluded.words', s.id, user.id, today(), int(b.score, 'Score 1 to 10', 1, 10), text(b.words, 140)); run("UPDATE scoops SET state='tasted' WHERE id=?", s.id) })
  const board = () => scoops().filter((s) => s.score !== null).sort((a, b) => b.score - a.score || b.tastes.length - a.tastes.length).slice(0, 10)

  route('GET', '/api/map', 'staff', ({ user }) => ({ me: user.id, parlours: all('SELECT * FROM parlours ORDER BY town, name'), scoops: scoops(), board: board().map((s) => s.id), count: get('SELECT COUNT(*) n FROM tastes WHERE person=?', user.id).n, flavours: get('SELECT COUNT(DISTINCT s.flavour) n FROM tastes t JOIN scoops s ON s.id=t.scoop WHERE t.person=?', user.id).n }))
  route('POST', '/api/parlours', 'staff', ({ body }) => { const name = str(body.name, 'Parlour', 60); must(!get('SELECT 1 FROM parlours WHERE name=?', name), 'Already there', 409); run('INSERT INTO parlours VALUES(?,?,?,?)', id(), name, str(body.town, 'Town', 60), text(body.season, 60)) })
  route('POST', '/api/scoops', 'staff', ({ body, user }) => want(body, user.name))
  route('POST', '/api/scoops/:id/queue', 'staff', ({ params }) => queue(params.id))
  route('POST', '/api/scoops/:id/taste', 'staff', ({ params, body, user }) => taste(params.id, body, user))
  route('DELETE', '/api/scoops/:id', 'staff', ({ params }) => tx(() => { const s = scoop(params.id); must(!get('SELECT 1 FROM tastes WHERE scoop=?', s.id), 'It has been tasted', 409); run('DELETE FROM scoops WHERE id=?', s.id) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'best_scoops', description: 'Top scored scoops and where to get them', inputSchema: object({}), run: () => board().map(({ flavour, parlour_name, town, score, tastes }) => ({ flavour, parlour: parlour_name, town, score, tasters: tastes.length })) },
    { name: 'wish_list', description: 'Flavours wanted but not yet tasted', inputSchema: object({}), run: () => scoops().filter((s) => s.state !== 'tasted').map(({ flavour, parlour_name, town }) => ({ flavour, parlour: parlour_name, town })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Scoopmap is running: http://localhost:${await build().listen()}`)
