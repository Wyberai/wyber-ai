// Gigbag: setlists for the band. Songs with key, tempo, length and each
// player's readiness, setlists ordered to a time slot with awkward changes
// pointed out, rehearsal notes, and a big-type stage view that works offline.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS songs(id TEXT PRIMARY KEY, title TEXT UNIQUE NOT NULL, key_ TEXT NOT NULL, bpm INTEGER NOT NULL, seconds INTEGER NOT NULL, tuning TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS ready(song TEXT NOT NULL, person TEXT NOT NULL, level INTEGER NOT NULL, PRIMARY KEY(song, person));
CREATE TABLE IF NOT EXISTS setlists(id TEXT PRIMARY KEY, name TEXT NOT NULL, date TEXT NOT NULL, slot INTEGER NOT NULL, songs TEXT NOT NULL DEFAULT '[]');
`
const LEVELS = ['learning', 'rehearsing', 'nailed']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'gigbag', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3240), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { band: 'Gigbag', gapSeconds: '30' }) })
  const { route, all, get, run, tx, audit, now } = app
  const { setting } = common(app, { editable: ['band', 'gapSeconds'], onRemove: (pid) => run('DELETE FROM ready WHERE person=?', pid) })
  const today = () => isoDay(now())
  const players = () => all('SELECT id, name FROM users WHERE active=1 ORDER BY name')
  // A song is only as ready as its least ready player.
  const songs = () => { const people = players(); return all('SELECT * FROM songs WHERE off=0 ORDER BY title').map((s) => { const levels = people.map((p) => ({ id: p.id, name: p.name, level: get('SELECT level FROM ready WHERE song=? AND person=?', s.id, p.id)?.level ?? 0 })); return { ...s, levels, stage: LEVELS[Math.min(...levels.map((l) => l.level))] } }) }
  const song = (sid) => { const s = get('SELECT * FROM songs WHERE id=? AND off=0', String(sid)); must(s, 'Song not found', 404); return s }
  const list = (lid) => { const l = get('SELECT * FROM setlists WHERE id=?', String(lid)); must(l, 'Setlist not found', 404); return l }
  const view = (l) => { const lib = songs(); const chosen = JSON.parse(l.songs).map((sid) => lib.find((s) => s.id === sid)).filter(Boolean); const seconds = chosen.reduce((t, s) => t + s.seconds, 0) + Math.max(0, chosen.length - 1) * Number(setting('gapSeconds')); const warnings = []; for (let i = 1; i < chosen.length; i++) if (chosen[i].tuning !== chosen[i - 1].tuning) warnings.push(`Retune to ${chosen[i].tuning} before ${chosen[i].title}`); const shaky = chosen.filter((s) => s.stage !== 'nailed').map((s) => s.title); return { ...l, songs: chosen, seconds, over: seconds - l.slot * 60, warnings, shaky } }
  const addSong = (b) => { const title = str(b.title, 'Title', 80); must(!get('SELECT 1 FROM songs WHERE title=? AND off=0', title), 'Already there', 409); run('DELETE FROM songs WHERE title=? AND off=1', title); run('INSERT INTO songs(id,title,key_,bpm,seconds,tuning,notes) VALUES(?,?,?,?,?,?,?)', id(), title, str(b.key, 'Key', 10), int(b.bpm, 'Tempo', 30, 300), int(b.seconds, 'Length in seconds', 20, 1800), str(b.tuning || 'Standard', 'Tuning', 30), text(b.notes, 300)) }
  const change = (lid, b) => tx(() => { const l = list(lid); let ids = JSON.parse(l.songs); const s = song(b.song); if (b.what === 'add') { must(!ids.includes(s.id), 'Already in the set', 409); ids.push(s.id) } else if (b.what === 'remove') ids = ids.filter((x) => x !== s.id); else { const i = ids.indexOf(s.id); must(b.what === 'up' && i > 0, 'Cannot move that', 409); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]] } run('UPDATE setlists SET songs=? WHERE id=?', JSON.stringify(ids), l.id) })

  route('GET', '/api/bag', 'staff', ({ user }) => ({ me: user.id, today: today(), songs: songs(), setlists: all('SELECT * FROM setlists ORDER BY date DESC LIMIT 20').map(view) }))
  route('POST', '/api/songs', 'staff', ({ body }) => addSong(body))
  route('POST', '/api/songs/:id/ready', 'staff', ({ params, body, user }) => { run('INSERT INTO ready VALUES(?,?,?) ON CONFLICT(song,person) DO UPDATE SET level=excluded.level', song(params.id).id, user.id, int(body.level, 'Level', 0, 2)) })
  route('POST', '/api/songs/:id/notes', 'staff', ({ params, body }) => { run('UPDATE songs SET notes=? WHERE id=?', text(body.notes, 300), song(params.id).id) })
  route('DELETE', '/api/songs/:id', 'staff', ({ params, user }) => { const s = song(params.id); run('UPDATE songs SET off=1 WHERE id=?', s.id); audit(user.name, `removed ${s.title}`) })
  route('POST', '/api/setlists', 'staff', ({ body }) => { const i = id(); run('INSERT INTO setlists(id,name,date,slot) VALUES(?,?,?,?)', i, str(body.name, 'Gig', 60), day(body.date), int(body.slot, 'Slot in minutes', 5, 300)); return { id: i } })
  route('POST', '/api/setlists/:id', 'staff', ({ params, body }) => change(params.id, body))
  route('DELETE', '/api/setlists/:id', 'staff', ({ params }) => { run('DELETE FROM setlists WHERE id=?', list(params.id).id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'song_readiness', description: 'Songs and how ready the band is on each', inputSchema: object({}), run: () => songs().map(({ title, key_, bpm, stage }) => ({ title, key: key_, bpm, stage })) },
    { name: 'next_setlist', description: 'The next gig’s setlist with running time and warnings', inputSchema: object({}), run: () => { const l = get('SELECT * FROM setlists WHERE date>=? ORDER BY date LIMIT 1', today()); if (!l) return { gig: null }; const v = view(l); return { gig: v.name, date: v.date, songs: v.songs.map((s) => s.title), minutes: Math.round(v.seconds / 60), slot: v.slot, retunes: v.warnings, not_nailed: v.shaky } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Gigbag is running: http://localhost:${await build().listen()}`)
