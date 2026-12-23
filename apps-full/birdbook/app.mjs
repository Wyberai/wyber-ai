// Birdbook: what you saw and where. Sightings from heard to seen to confirmed
// by someone else in the group, a life list and year list per watcher, sensitive
// species with their place hidden, and an export.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sightings(id TEXT PRIMARY KEY, person TEXT NOT NULL, species TEXT NOT NULL, place TEXT NOT NULL, date TEXT NOT NULL, count INTEGER NOT NULL, how TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', sensitive INTEGER NOT NULL DEFAULT 0, confirmed_by TEXT);
`
const tidy = (s) => { const t = str(s, 'Species', 60).replace(/\s+/g, ' '); return t[0].toUpperCase() + t.slice(1).toLowerCase() }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'birdbook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3219), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { group: 'Birdbook' }) })
  const { route, all, get, run, emit, now } = app
  const { setting } = common(app, { editable: ['group'] })
  const today = () => isoDay(now())
  // A sensitive sighting keeps its place to whoever recorded it.
  const view = (s, user) => ({ ...s, place: s.sensitive && s.person !== user?.id ? 'Place kept private' : s.place, who: get('SELECT name FROM users WHERE id=?', s.person)?.name, confirmer: s.confirmed_by ? get('SELECT name FROM users WHERE id=?', s.confirmed_by)?.name : null, stage: s.confirmed_by ? 'confirmed' : s.how, mine: s.person === user?.id })
  const recent = (user) => all('SELECT * FROM sightings ORDER BY date DESC, rowid DESC LIMIT 60').map((s) => view(s, user))
  const list = (pid, year) => all('SELECT species, MIN(date) first, COUNT(*) times FROM sightings WHERE person=? AND how=\'seen\' AND date LIKE ? GROUP BY species ORDER BY species', pid, year ? year + '-%' : '%')
  const add = (pid, b) => { const date = b.date ? day(b.date) : today(); must(date <= today(), 'That day has not happened'); must(['heard', 'seen'].includes(b.how), 'Heard or seen'); const species = tidy(b.species); const first = b.how === 'seen' && !get("SELECT 1 FROM sightings WHERE person=? AND species=? AND how='seen'", pid, species); run('INSERT INTO sightings(id,person,species,place,date,count,how,note,sensitive) VALUES(?,?,?,?,?,?,?,?,?)', id(), pid, species, str(b.place, 'Place', 80), date, int(b.count || 1, 'How many', 1, 100000), b.how, text(b.note, 300), b.sensitive ? 1 : 0); emit('bird.recorded', { species, new_to_list: first }); return { species, new_to_list: first } }
  const one = (sid) => { const s = get('SELECT * FROM sightings WHERE id=?', String(sid)); must(s, 'Not found', 404); return s }
  const stats = (user) => ({ life: list(user.id), year: list(user.id, today().slice(0, 4)).length, group: get("SELECT COUNT(DISTINCT species) n FROM sightings WHERE how='seen'").n, places: all('SELECT place name, COUNT(DISTINCT species) value FROM sightings WHERE person=? GROUP BY place ORDER BY 2 DESC LIMIT 5', user.id) })

  route('GET', '/api/book', 'staff', ({ user }) => ({ group: setting('group'), today: today(), sightings: recent(user), stats: stats(user), known: all('SELECT DISTINCT species FROM sightings ORDER BY species').map((r) => r.species) }))
  route('POST', '/api/sightings', 'staff', ({ user, body }) => add(user.id, body))
  // Someone else has to agree before a sighting counts as confirmed.
  route('POST', '/api/sightings/:id/confirm', 'staff', ({ params, user }) => { const s = one(params.id); must(s.person !== user.id, 'Someone else has to confirm yours', 409); must(!s.confirmed_by && s.how === 'seen', 'Only an unconfirmed sighting seen by eye', 409); run('UPDATE sightings SET confirmed_by=? WHERE id=?', user.id, s.id) })
  route('DELETE', '/api/sightings/:id', 'staff', ({ params, user }) => { const s = one(params.id); must(s.person === user.id || user.role === 'owner', 'Not yours', 403); run('DELETE FROM sightings WHERE id=?', s.id) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'species', 'count', 'place', 'how', 'confirmed', 'note'], ...all('SELECT * FROM sightings WHERE person=? ORDER BY date', user.id).map((s) => [s.date, s.species, s.count, s.place, s.how, s.confirmed_by ? 'yes' : '', s.note])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => ({ id: get("SELECT id FROM users WHERE role='owner'")?.id })
  tools.push(
    { name: 'recent_birds', description: 'Recent sightings in the group, with sensitive places withheld', inputSchema: object({}), run: () => recent(null).slice(0, 20).map(({ species, place, date, count, stage, who }) => ({ species, place, date, count, stage, who })) },
    { name: 'life_list', description: 'Species the account owner has seen, with first date', inputSchema: object({}), run: () => list(owner().id) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Birdbook is running: http://localhost:${await build().listen()}`)
