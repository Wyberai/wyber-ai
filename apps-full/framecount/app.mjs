// Framecount: a photographer's galleries. Shoots, frames uploaded as small
// previews, a private gallery with PIN, client picks up to the package, delivery.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { randomInt } from 'node:crypto'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS shoots(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, pin TEXT NOT NULL, title TEXT NOT NULL, client TEXT NOT NULL, email TEXT NOT NULL, date TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'booked', included INTEGER NOT NULL, extra INTEGER NOT NULL, expires TEXT, picked TEXT, link TEXT NOT NULL DEFAULT '', fails INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS frames(id TEXT PRIMARY KEY, shoot TEXT NOT NULL REFERENCES shoots(id), name TEXT NOT NULL, data TEXT NOT NULL, pick INTEGER NOT NULL DEFAULT 0, comment TEXT NOT NULL DEFAULT '', UNIQUE(shoot, name));
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'framecount', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3080), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { studio: 'Harbour Light Photography', currency: 'USD', days: '30' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency', 'days'] })
  const today = () => isoDay(now())

  const shoot = (s) => { const x = get('SELECT * FROM shoots WHERE id=?', String(s)); must(x, 'Shoot not found', 404); return x }
  const counts = (s) => { const c = get('SELECT COUNT(*) frames, COALESCE(SUM(pick),0) picks FROM frames WHERE shoot=?', s.id); const extras = Math.max(0, c.picks - s.included); return { ...c, extras, extraCost: extras * s.extra, expired: !!s.expires && s.expires < today() } }
  const shape = (s) => ({ ...s, ...counts(s) })
  const list = () => all('SELECT * FROM shoots ORDER BY date DESC').map(shape)

  const create = (b) => { const sid = id(); run('INSERT INTO shoots(id,token,pin,title,client,email,date,included,extra) VALUES(?,?,?,?,?,?,?,?,?)', sid, id() + id(), String(randomInt(100000, 1000000)), str(b.title, 'Title', 120), str(b.client, 'Client', 120), email(b.email), day(b.date), int(b.included, 'Photos included', 1, 2000), int(b.extra ?? 0, 'Price per extra', 0, 1e9)); return { id: sid } }
  const shot = (sid) => { const s = shoot(sid); must(s.stage === 'booked', 'Already marked as shot', 409); must(s.date <= today(), 'The shoot has not happened', 409); run("UPDATE shoots SET stage='shot' WHERE id=?", s.id) }
  // Only small JPEG or PNG previews are kept; full files stay with the photographer.
  const upload = (sid, b) => tx(() => { const s = shoot(sid); must(['shot', 'editing'].includes(s.stage), 'Mark it as shot first', 409); const data = String(b.data ?? ''); must(/^data:image\/(jpeg|png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(data), 'Choose a JPEG or PNG'); must(data.length < 180000, 'Preview is too large'); must(get('SELECT COUNT(*) n FROM frames WHERE shoot=?', s.id).n < 1000, 'Gallery is full', 409); run('INSERT INTO frames(id,shoot,name,data) VALUES(?,?,?,?) ON CONFLICT(shoot,name) DO UPDATE SET data=excluded.data', id(), s.id, str(b.name, 'File name', 120), data); run("UPDATE shoots SET stage='editing' WHERE id=?", s.id) })
  const publish = (sid, user) => tx(() => { const s = shoot(sid); must(s.stage === 'editing', 'Upload frames first', 409); run("UPDATE shoots SET stage='proofing', expires=?, fails=0 WHERE id=?", addDays(today(), Number(setting('days'))), s.id); notify(s.email, `Your photos: ${s.title}`, `/?g=${s.token}\nPIN ${s.pin}`); audit(user.name, `published gallery ${s.title}`) })
  const deliver = (sid, b, user) => tx(() => { const s = shoot(sid); must(s.picked, 'The client has not sent their picks', 409); must(s.stage !== 'delivered', 'Already delivered', 409); const link = str(b.link, 'Download link', 500); must(/^https:\/\//i.test(link), 'Use an https link'); run("UPDATE shoots SET stage='delivered', link=? WHERE id=?", link, s.id); notify(s.email, `Your finished photos: ${s.title}`, `/?g=${s.token}`); audit(user.name, `delivered ${s.title}`) })

  // The gallery needs both the link and the PIN; wrong PINs lock it.
  const unlock = (token, pin) => { const s = get('SELECT * FROM shoots WHERE token=?', token); must(s, 'That link does not work', 404); must(['proofing', 'delivered'].includes(s.stage) || s.picked, 'This gallery is not ready', 404); must(s.fails < 10, 'Too many wrong PINs: ask your photographer to reset it', 429); if (String(pin) !== s.pin) { run('UPDATE shoots SET fails=fails+1 WHERE id=?', s.id); must(false, 'Wrong PIN', 403) } must(s.stage === 'delivered' || !counts(s).expired, 'This gallery has expired', 409); return s }
  const gallery = (s) => ({ studio: setting('studio'), currency: setting('currency'), title: s.title, client: s.client, stage: s.stage, included: s.included, extra: s.extra, expires: s.expires, picked: s.picked, link: s.stage === 'delivered' ? s.link : '', ...counts(s), photos: all('SELECT id, name, data, pick, comment FROM frames WHERE shoot=? ORDER BY name', s.id) })
  const act = (s, b) => tx(() => {
    if (b.action === 'open') return
    must(s.stage === 'proofing' && !s.picked, 'Your picks have already been sent', 409)
    if (b.action === 'send') { const c = counts(s); must(c.picks > 0, 'Pick at least one photo', 409); run('UPDATE shoots SET picked=? WHERE id=?', today(), s.id); emit('gallery.picks_sent', { title: s.title, picks: c.picks, extras: c.extras }); return }
    const f = get('SELECT * FROM frames WHERE id=? AND shoot=?', String(b.frame), s.id); must(f, 'Photo not found', 404)
    if (b.action === 'pick') run('UPDATE frames SET pick=1-pick WHERE id=?', f.id)
    else { must(b.action === 'comment', 'Unknown action'); run('UPDATE frames SET comment=? WHERE id=?', text(b.comment, 300), f.id) }
  })

  route('GET', '/api/shoots', 'staff', () => ({ today: today(), shoots: list() }))
  route('GET', '/api/shoots/:id', 'staff', ({ params }) => { const s = shoot(params.id); return { ...shape(s), photos: all('SELECT id, name, data, pick, comment FROM frames WHERE shoot=? ORDER BY name', s.id) } })
  route('POST', '/api/shoots', 'staff', ({ body }) => create(body))
  route('POST', '/api/shoots/:id/shot', 'staff', ({ params }) => shot(params.id))
  route('POST', '/api/shoots/:id/frames', 'staff', ({ params, body }) => upload(params.id, body))
  route('POST', '/api/shoots/:id/publish', 'staff', ({ params, user }) => publish(params.id, user))
  route('POST', '/api/shoots/:id/extend', 'staff', ({ params }) => { const s = shoot(params.id); must(s.expires, 'Not published', 409); run('UPDATE shoots SET expires=?, fails=0 WHERE id=?', addDays(today(), Number(setting('days'))), s.id) })
  route('POST', '/api/shoots/:id/deliver', 'staff', ({ params, body, user }) => deliver(params.id, body, user))
  route('POST', '/api/public/g/:token', 'anyone', ({ params, body, req }) => { limit('g:' + req.socket.remoteAddress, 600); const s = unlock(params.token, body.pin); act(s, body); return gallery(shoot(s.id)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'shoots', description: 'Shoots with stage and picks', inputSchema: object({}), run: () => list().map((s) => ({ title: s.title, client: s.client, date: s.date, stage: s.stage, frames: s.frames, picks: s.picks, picksSent: s.picked, expired: s.expired })) },
    { name: 'ready_to_edit', description: 'Galleries whose picks have arrived but are not delivered, with file names', inputSchema: object({}), run: () => list().filter((s) => s.picked && s.stage !== 'delivered').map((s) => ({ title: s.title, files: all('SELECT name, comment FROM frames WHERE shoot=? AND pick=1 ORDER BY name', s.id) })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Framecount is running: http://localhost:${await build().listen()}`)
