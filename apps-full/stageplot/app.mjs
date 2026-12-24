// Stageplot: show running. A cue sheet with timings, a live "go" that the whole
// crew follows on their own screens, the stage plot, and crew calls.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS shows(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, title TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, curfew TEXT NOT NULL DEFAULT '', live_cue TEXT, live_since INTEGER, started INTEGER, ended INTEGER);
CREATE TABLE IF NOT EXISTS cues(id TEXT PRIMARY KEY, show_id TEXT NOT NULL REFERENCES shows(id) ON DELETE CASCADE, position INTEGER NOT NULL, dept TEXT NOT NULL, label TEXT NOT NULL, seconds INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', went INTEGER, ran INTEGER);
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, show_id TEXT NOT NULL REFERENCES shows(id) ON DELETE CASCADE, label TEXT NOT NULL, kind TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, show_id TEXT NOT NULL REFERENCES shows(id) ON DELETE CASCADE, name TEXT NOT NULL, role TEXT NOT NULL, time TEXT NOT NULL, here INTEGER NOT NULL DEFAULT 0);
`
const DEPTS = ['sound', 'light', 'video', 'stage']
const KINDS = ['mic', 'amp', 'monitor', 'drums', 'keys', 'riser', 'light']
const clock = (v, n) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(v), `${n} is a time like 19:30`); return v }
export const addClock = (hhmm, seconds) => { const [h, m] = hhmm.split(':').map(Number); const t = (h * 3600 + m * 60 + seconds) % 86400; return `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}` }

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'stageplot', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3022), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => defaults(run, { venue: 'The Lantern Hall' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['venue'] })

  const show = (sid) => { const s = get('SELECT * FROM shows WHERE id=?', String(sid)); must(s, 'Show not found', 404); return s }
  const cues = (sid) => all('SELECT * FROM cues WHERE show_id=? ORDER BY position', sid)
  // Planned times run from the start time; once live, the rest slide by how late we are.
  function sheet(sid) {
    const s = show(sid)
    let at = 0
    const list = cues(s.id).map((c) => { const row = { ...c, at: addClock(s.start, at), offset: at }; at += c.seconds; return row })
    let drift = 0
    const live = list.find((c) => c.id === s.live_cue)
    if (live && s.started) drift = Math.round((s.live_since - s.started) / 1000) - live.offset + Math.max(0, Math.round((now().getTime() - s.live_since) / 1000) - live.seconds)
    const finish = addClock(s.start, at + drift)
    const limit = s.curfew ? (Number(s.curfew.slice(0, 2)) * 60 + Number(s.curfew.slice(3))) : null
    const end = Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3)) + Math.ceil((at + drift) / 60)
    return { ...s, cues: list, length: at, drift, finish, over: limit == null ? 0 : Math.max(0, end - (limit <= Number(s.start.slice(0, 2)) * 60 ? limit + 1440 : limit)) }
  }
  const items = (sid) => all('SELECT id, label, kind, x, y FROM items WHERE show_id=?', sid)
  const calls = (sid) => all('SELECT id, name, role, time, here FROM calls WHERE show_id=? ORDER BY time', sid)
  const full = (sid) => ({ ...sheet(sid), items: items(sid), calls: calls(sid) })

  const editable = (sid) => { const s = show(sid); must(!s.started || s.ended, 'The show is running; stop it before changing the sheet', 409); return s }
  function addCue(sid, b) {
    show(sid)
    must(DEPTS.includes(b.dept), 'Choose a department')
    const position = get('SELECT COALESCE(MAX(position),0) n FROM cues WHERE show_id=?', sid).n + 1
    run('INSERT INTO cues(id,show_id,position,dept,label,seconds,note) VALUES(?,?,?,?,?,?,?)', id(), sid, position, b.dept, str(b.label, 'Cue', 160), int(b.seconds, 'Length in seconds', 0, 36000), text(b.note, 500))
  }
  const move = (cid, by) => tx(() => {
    const c = get('SELECT * FROM cues WHERE id=?', cid)
    must(c, 'Cue not found', 404)
    editable(c.show_id)
    const other = get(`SELECT * FROM cues WHERE show_id=? AND position ${by < 0 ? '<' : '>'} ? ORDER BY position ${by < 0 ? 'DESC' : 'ASC'} LIMIT 1`, c.show_id, c.position)
    if (!other) return
    run('UPDATE cues SET position=? WHERE id=?', other.position, c.id)
    run('UPDATE cues SET position=? WHERE id=?', c.position, other.id)
  })
  // "Go" names the cue it expects, so two people pressing together fire it once.
  const go = (sid, expect, user) => tx(() => {
    const s = show(sid), list = cues(s.id), t = now().getTime()
    must(list.length, 'There are no cues', 409)
    must(!s.ended, 'This show has finished; reset it to run again', 409)
    const i = list.findIndex((c) => c.id === s.live_cue)
    const next = list[i + 1]
    must((expect ?? null) === (s.live_cue ?? null), 'Someone else has already called that cue', 409)
    if (i >= 0) run('UPDATE cues SET ran=? WHERE id=?', Math.round((t - s.live_since) / 1000), list[i].id)
    if (next) {
      run('UPDATE cues SET went=? WHERE id=?', t, next.id)
      run('UPDATE shows SET live_cue=?, live_since=?, started=COALESCE(started,?) WHERE id=?', next.id, t, t, s.id)
    } else {
      run('UPDATE shows SET live_cue=NULL, ended=? WHERE id=?', t, s.id)
      audit(user.name, `${s.title} finished`)
      emit('show.finished', { title: s.title })
    }
  })
  const reset = (sid, user) => tx(() => { const s = show(sid); run('UPDATE shows SET live_cue=NULL, live_since=NULL, started=NULL, ended=NULL WHERE id=?', s.id); run('UPDATE cues SET went=NULL, ran=NULL WHERE show_id=?', s.id); audit(user.name, `${s.title} reset`) })
  const copy = (sid, date) => tx(() => {
    const s = show(sid), nid = id()
    run('INSERT INTO shows(id,token,title,date,start,curfew) VALUES(?,?,?,?,?,?)', nid, id() + id(), s.title, day(date), s.start, s.curfew)
    for (const c of cues(s.id)) run('INSERT INTO cues(id,show_id,position,dept,label,seconds,note) VALUES(?,?,?,?,?,?,?)', id(), nid, c.position, c.dept, c.label, c.seconds, c.note)
    for (const i of items(s.id)) run('INSERT INTO items VALUES(?,?,?,?,?,?)', id(), nid, i.label, i.kind, i.x, i.y)
    return { id: nid }
  })

  route('GET', '/api/shows', 'staff', () => all('SELECT id, title, date, start, ended, live_cue FROM shows ORDER BY date DESC, start'))
  route('POST', '/api/shows', 'owner', ({ body }) => { const sid = id(); run('INSERT INTO shows(id,token,title,date,start,curfew) VALUES(?,?,?,?,?,?)', sid, id() + id(), str(body.title, 'Title', 160), day(body.date), clock(body.start, 'Start'), body.curfew ? clock(body.curfew, 'Curfew') : ''); return { id: sid } })
  route('GET', '/api/shows/:id', 'staff', ({ params }) => full(params.id))
  route('POST', '/api/shows/:id/copy', 'owner', ({ params, body }) => copy(params.id, body.date))
  route('POST', '/api/shows/:id/cues', 'staff', ({ params, body }) => { editable(params.id); addCue(params.id, body) })
  route('POST', '/api/cues/:id/move', 'staff', ({ params, body }) => move(params.id, body.by < 0 ? -1 : 1))
  route('DELETE', '/api/cues/:id', 'staff', ({ params }) => { const c = get('SELECT * FROM cues WHERE id=?', params.id); must(c, 'Cue not found', 404); editable(c.show_id); run('DELETE FROM cues WHERE id=?', c.id) })
  route('POST', '/api/shows/:id/go', 'staff', ({ params, body, user }) => go(params.id, body.expect, user))
  route('POST', '/api/shows/:id/reset', 'owner', ({ params, user }) => reset(params.id, user))
  route('POST', '/api/shows/:id/items', 'staff', ({ params, body }) => { show(params.id); must(KINDS.includes(body.kind), 'Unknown item'); run('INSERT INTO items VALUES(?,?,?,?,?,?)', id(), params.id, str(body.label, 'Label', 40), body.kind, int(body.x ?? 50, 'x', 0, 100), int(body.y ?? 50, 'y', 0, 100)) })
  route('PATCH', '/api/items/:id', 'staff', ({ params, body }) => { must(run('UPDATE items SET x=?, y=? WHERE id=?', int(body.x, 'x', 0, 100), int(body.y, 'y', 0, 100), params.id).changes, 'Item not found', 404) })
  route('DELETE', '/api/items/:id', 'staff', ({ params }) => { run('DELETE FROM items WHERE id=?', params.id) })
  route('POST', '/api/shows/:id/calls', 'staff', ({ params, body }) => { show(params.id); run('INSERT INTO calls(id,show_id,name,role,time) VALUES(?,?,?,?,?)', id(), params.id, str(body.name, 'Name', 80), str(body.role, 'Role', 80), clock(body.time, 'Call time')) })
  route('PATCH', '/api/calls/:id', 'staff', ({ params, body }) => { run('UPDATE calls SET here=? WHERE id=?', body.here ? 1 : 0, params.id) })
  // The call board and running order for anyone backstage, with no way to change it.
  route('GET', '/api/public/board/:token', 'anyone', ({ params }) => {
    const x = get('SELECT id FROM shows WHERE token=?', params.token)
    must(x, 'That link does not match a show', 404)
    const s = sheet(x.id)
    return { venue: setting('venue'), title: s.title, date: s.date, start: s.start, finish: s.finish, live: s.live_cue, ended: !!s.ended, drift: s.drift, cues: s.cues.map((c) => ({ id: c.id, at: c.at, dept: c.dept, label: c.label })), calls: calls(x.id).map(({ id: _, here: __, ...c }) => c) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'shows', description: 'All shows', inputSchema: object({}), run: () => all('SELECT id, title, date, start FROM shows ORDER BY date') },
    { name: 'running_order', description: 'Cue sheet with planned times and how late it is running (seconds)', inputSchema: object({ id: s }, ['id']), run: (a) => { const { token, ...x } = full(a.id); return x } },
    { name: 'add_cue', description: 'Add a cue: dept is sound, light, video or stage', inputSchema: object({ showId: s, dept: s, label: s, seconds: { type: 'integer' }, note: s }, ['showId', 'dept', 'label', 'seconds']), run: (a) => { editable(a.showId); addCue(a.showId, a); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Stageplot is running: http://localhost:${await build().listen()}`)
