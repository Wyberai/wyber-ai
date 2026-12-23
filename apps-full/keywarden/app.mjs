// Keywarden: viewings and keys in hand. Properties with their keys, viewings
// booked without double booking, who has which key right now, overdue keys
// shouted about, and feedback captured when it comes back.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS homes(id TEXT PRIMARY KEY, address TEXT NOT NULL, hook TEXT UNIQUE NOT NULL, owner_name TEXT NOT NULL, note TEXT NOT NULL, gone INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS viewings(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, home TEXT NOT NULL REFERENCES homes(id), date TEXT NOT NULL, time TEXT NOT NULL, minutes INTEGER NOT NULL, visitor TEXT NOT NULL, contact TEXT NOT NULL, agent TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'booked', holder TEXT, out_at INTEGER, back_at INTEGER, liked INTEGER, feedback TEXT NOT NULL DEFAULT '');
`
const mins = (t) => { must(/^([01]\d|2[0-3]):[0-5]\d$/.test(t), 'A time like 14:30'); return Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'keywarden', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3236), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { agency: 'Keywarden', overdueHours: '2' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['agency', 'overdueHours'] })
  const today = () => isoDay(now())
  const home = (hid) => { const x = get('SELECT * FROM homes WHERE id=? AND gone=0', String(hid)); must(x, 'Property not found', 404); return x }
  const viewing = (vid) => { const v = get('SELECT * FROM viewings WHERE id=?', String(vid)); must(v, 'Viewing not found', 404); return v }
  const view = (v) => { const h_ = get('SELECT * FROM homes WHERE id=?', v.home); return { ...v, address: h_.address, hook: h_.hook, agent_name: get('SELECT name FROM users WHERE id=?', v.agent)?.name, holder_name: v.holder ? get('SELECT name FROM users WHERE id=?', v.holder)?.name : null, overdue: v.state === 'key out' && now().getTime() - v.out_at > Number(setting('overdueHours')) * 3600000 } }
  // Two viewings of one property, or one agent in two places, cannot overlap.
  const clash = (homeId, agent, date, start, length) => all("SELECT * FROM viewings WHERE date=? AND state<>'cancelled' AND (home=? OR agent=?)", date, homeId, agent).find((v) => mins(v.time) < start + length && start < mins(v.time) + v.minutes)
  const book = (b, user) => tx(() => { const h_ = home(b.home), date = day(b.date), start = mins(b.time), length = int(b.minutes || 30, 'Minutes', 10, 240); must(date >= today(), 'That day has passed'); const agent = b.agent ? get('SELECT id FROM users WHERE id=? AND active=1', b.agent)?.id : user.id; must(agent, 'Agent not found', 404); must(!clash(h_.id, agent, date, start, length), 'That clashes with another viewing', 409); const contact = email(b.contact), token = id() + id(); run('INSERT INTO viewings(id,token,home,date,time,minutes,visitor,contact,agent) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, h_.id, date, b.time, length, str(b.visitor, 'Visitor', 60), contact, agent); notify(contact, `Viewing ${date} at ${b.time}: ${h_.address}`, `/?viewing=${token}`); return { token } })
  const keyOut = (vid, user) => tx(() => { const v = viewing(vid); must(v.state === 'booked' && v.date === today(), 'Keys go out on the day of a booked viewing', 409); must(!get("SELECT 1 FROM viewings WHERE home=? AND state='key out'", v.home), 'That key is already out', 409); run("UPDATE viewings SET state='key out', holder=?, out_at=? WHERE id=?", user.id, now().getTime(), v.id) })
  const keyBack = (vid, b) => tx(() => { const v = viewing(vid); must(v.state === 'key out', 'That key is not out', 409); run("UPDATE viewings SET state='returned', back_at=?, liked=?, feedback=? WHERE id=?", now().getTime(), b.liked ? int(b.liked, 'Interest 1 to 5', 1, 5) : null, text(b.feedback, 300), v.id); emit('key.returned', { address: home(v.home).address }) })
  const cancel = (vid) => { const v = viewing(vid); must(v.state === 'booked', 'Only booked viewings can be cancelled', 409); run("UPDATE viewings SET state='cancelled' WHERE id=?", v.id) }
  const diary = () => all("SELECT * FROM viewings WHERE state IN ('booked','key out') OR date=? ORDER BY date, time LIMIT 100", today()).filter((v) => v.state !== 'cancelled').map(view)
  const homes = () => all('SELECT * FROM homes WHERE gone=0 ORDER BY address').map((x) => ({ ...x, out: get("SELECT u.name FROM viewings v JOIN users u ON u.id=v.holder WHERE v.home=? AND v.state='key out'", x.id)?.name ?? null, viewings: get("SELECT COUNT(*) n FROM viewings WHERE home=? AND state='returned'", x.id).n, interest: get('SELECT ROUND(AVG(liked),1) n FROM viewings WHERE home=? AND liked IS NOT NULL', x.id).n, feedback: all("SELECT date, visitor, liked, feedback FROM viewings WHERE home=? AND feedback<>'' ORDER BY date DESC LIMIT 5", x.id) }))

  route('GET', '/api/desk', 'staff', () => ({ today: today(), homes: homes(), viewings: diary(), people: all('SELECT id, name FROM users WHERE active=1 ORDER BY name') }))
  route('POST', '/api/homes', 'staff', ({ body }) => { const hook = str(body.hook, 'Key hook', 20).toUpperCase(); must(!get('SELECT 1 FROM homes WHERE hook=?', hook), 'That hook is taken', 409); run('INSERT INTO homes(id,address,hook,owner_name,note) VALUES(?,?,?,?,?)', id(), str(body.address, 'Address', 120), hook, text(body.owner_name, 60), text(body.note, 200)) })
  route('DELETE', '/api/homes/:id', 'owner', ({ params, user }) => tx(() => { const x = home(params.id); must(!get("SELECT 1 FROM viewings WHERE home=? AND state='key out'", x.id), 'Get the key back first', 409); run("UPDATE viewings SET state='cancelled' WHERE home=? AND state='booked'", x.id); run("UPDATE homes SET gone=1, hook=hook||'-'||id WHERE id=?", x.id); audit(user.name, `removed ${x.address}`) }))
  route('POST', '/api/viewings', 'staff', ({ body, user }) => book(body, user))
  route('POST', '/api/viewings/:id/out', 'staff', ({ params, user }) => keyOut(params.id, user))
  route('POST', '/api/viewings/:id/back', 'staff', ({ params, body }) => keyBack(params.id, body))
  route('POST', '/api/viewings/:id/cancel', 'staff', ({ params }) => cancel(params.id))

  // The visitor's link: when and where, and a way to cancel. No key details.
  const visit = (token) => { const v = get('SELECT * FROM viewings WHERE token=?', token); must(v, 'Not found', 404); return v }
  const visitView = (v) => ({ agency: setting('agency'), address: get('SELECT address FROM homes WHERE id=?', v.home).address, date: v.date, time: v.time, state: v.state === 'key out' || v.state === 'returned' ? 'attended' : v.state })
  route('GET', '/api/public/viewing/:token', 'anyone', ({ params, req }) => { limit('kw:' + req.socket.remoteAddress, 60); return visitView(visit(params.token)) })
  route('POST', '/api/public/viewing/:token/cancel', 'anyone', ({ params, req }) => { limit('kwc:' + req.socket.remoteAddress, 10); cancel(visit(params.token).id); return visitView(visit(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'keys_out', description: 'Which keys are out, with whom, and whether overdue', inputSchema: object({}), run: () => diary().filter((v) => v.state === 'key out').map(({ address, hook, holder_name, overdue }) => ({ address, hook, with: holder_name, overdue })) },
    { name: 'todays_viewings', description: 'Viewings booked for today', inputSchema: object({}), run: () => diary().filter((v) => v.date === today()).map(({ time, address, visitor, agent_name, state }) => ({ time, address, visitor, agent: agent_name, state })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Keywarden is running: http://localhost:${await build().listen()}`)
