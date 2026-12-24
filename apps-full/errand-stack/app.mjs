// Errand Stack: group errands by street. Errands with a street and a place,
// today's round ordered street by street in the order you walk them, who has
// claimed what, and the things that repeat coming back.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS streets(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, place INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS errands(id TEXT PRIMARY KEY, what TEXT NOT NULL, shop TEXT NOT NULL, street TEXT NOT NULL REFERENCES streets(id), due TEXT NOT NULL, every INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'listed', who TEXT, done TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'errand-stack', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3258), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Errand Stack' }) })
  const { route, all, get, run, tx, audit, now } = app
  common(app, { editable: ['home'], onRemove: (pid) => run("UPDATE errands SET state='listed', who=NULL WHERE who=? AND state='on route'", pid) })
  const today = () => isoDay(now())
  const streets = () => all('SELECT * FROM streets ORDER BY place, name')
  const view = (e) => ({ ...e, stage: e.state, who_name: e.who ? get('SELECT name FROM users WHERE id=?', e.who)?.name ?? null : null, late: e.state !== 'sorted' && e.due < today() })
  const errands = () => all("SELECT * FROM errands WHERE state<>'sorted' OR done>=? ORDER BY due", addDays(today(), -7)).map(view)
  // The round: everything due by today (plus claimed ones), grouped by street.
  const round = () => { const due = errands().filter((e) => e.state !== 'sorted' && (e.due <= today() || e.state === 'on route')); return streets().map((s) => ({ ...s, errands: due.filter((e) => e.street === s.id) })).filter((s) => s.errands.length) }
  const streetId = (name) => { const n = str(name, 'Street', 60); const s = get('SELECT id FROM streets WHERE lower(name)=lower(?)', n); if (s) return s.id; const i = id(); run('INSERT INTO streets VALUES(?,?,?)', i, n, get('SELECT COALESCE(MAX(place),0)+1 n FROM streets').n); return i }
  const add = (b) => tx(() => { const what = str(b.what, 'Errand', 100); run('INSERT INTO errands(id,what,shop,street,due,every) VALUES(?,?,?,?,?,?)', id(), what, text(b.shop, 60), streetId(b.street), b.due ? day(b.due) : today(), b.every ? int(b.every, 'Every how many days', 1, 366) : 0) })
  const one = (eid) => { const e = get('SELECT * FROM errands WHERE id=?', String(eid)); must(e, 'Errand not found', 404); return e }
  const claim = (eid, user) => tx(() => { const e = one(eid); must(e.state === 'listed', e.state === 'sorted' ? 'Already sorted' : 'Someone has it', 409); run("UPDATE errands SET state='on route', who=? WHERE id=?", user.id, e.id) })
  const release = (eid, user) => { const e = one(eid); must(e.state === 'on route' && (e.who === user.id || user.role === 'owner'), 'Not yours to drop', 409); run("UPDATE errands SET state='listed', who=NULL WHERE id=?", e.id) }
  // A repeating errand makes its next one as this one is sorted.
  const sorted = (eid, user) => tx(() => { const e = one(eid); must(e.state !== 'sorted', 'Already sorted', 409); run("UPDATE errands SET state='sorted', who=?, done=? WHERE id=?", user.id, today(), e.id); if (e.every) run('INSERT INTO errands(id,what,shop,street,due,every) VALUES(?,?,?,?,?,?)', id(), e.what, e.shop, e.street, addDays(today(), e.every), e.every) })
  const move = (sid, up) => tx(() => { const list = streets(); const i = list.findIndex((s) => s.id === sid); const j = up ? i - 1 : i + 1; must(i >= 0 && list[j], 'Cannot move that', 409); [list[i], list[j]] = [list[j], list[i]]; list.forEach((s, n) => run('UPDATE streets SET place=? WHERE id=?', n + 1, s.id)) })

  route('GET', '/api/errands', 'staff', ({ user }) => ({ me: user.id, today: today(), streets: streets(), errands: errands(), round: round() }))
  route('POST', '/api/errands', 'staff', ({ body }) => add(body))
  route('POST', '/api/errands/:id/claim', 'staff', ({ params, user }) => claim(params.id, user))
  route('POST', '/api/errands/:id/release', 'staff', ({ params, user }) => release(params.id, user))
  route('POST', '/api/errands/:id/sorted', 'staff', ({ params, user }) => sorted(params.id, user))
  route('POST', '/api/streets/:id/move', 'staff', ({ params, body }) => move(params.id, !!body.up))
  route('DELETE', '/api/errands/:id', 'staff', ({ params, user }) => { const e = one(params.id); run('DELETE FROM errands WHERE id=?', e.id); audit(user.name, `dropped ${e.what}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'todays_round', description: 'Errands due, street by street in walking order', inputSchema: object({}), run: () => round().map((s) => ({ street: s.name, errands: s.errands.map((e) => ({ what: e.what, shop: e.shop, claimed_by: e.who_name })) })) },
    { name: 'add_errand', description: 'Add an errand on a street', inputSchema: object({ what: { type: 'string' }, street: { type: 'string' }, shop: { type: 'string' }, due: { type: 'string', description: 'YYYY-MM-DD' } }, ['what', 'street']), run: (a) => { add(a); return { added: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Errand Stack is running: http://localhost:${await build().listen()}`)
