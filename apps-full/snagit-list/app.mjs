// Snagit List: walk the build, log the faults. Snags by site and room, with a
// trade and a date, spotted, assigned, fixed and then checked; a trade sees
// their own list from a link, and the handover report is one export.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS sites(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, next INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS trades(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, contact TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS snags(id TEXT PRIMARY KEY, site TEXT NOT NULL REFERENCES sites(id), ref INTEGER NOT NULL, room TEXT NOT NULL, what TEXT NOT NULL, urgent INTEGER NOT NULL, trade TEXT, due TEXT, state TEXT NOT NULL DEFAULT 'spotted', note TEXT NOT NULL DEFAULT '', checked TEXT, raised TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'snagit-list', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3237), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Snagit List' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company'] })
  const today = () => isoDay(now())
  const sites = () => all('SELECT * FROM sites ORDER BY name')
  const trades = () => all('SELECT * FROM trades ORDER BY name')
  const view = (s) => ({ ...s, trade_name: s.trade ? get('SELECT name FROM trades WHERE id=?', s.trade)?.name : null, site_name: get('SELECT name FROM sites WHERE id=?', s.site).name, late: !!s.due && s.due < today() && s.state !== 'fixed', stage: s.state === 'fixed' && s.checked ? 'closed' : s.state })
  const snags = () => all("SELECT * FROM snags WHERE checked IS NULL OR checked>=? ORDER BY checked IS NOT NULL, urgent DESC, due IS NULL, due, ref", addDays(today(), -14)).map(view)
  const one = (sid) => { const s = get('SELECT * FROM snags WHERE id=?', String(sid)); must(s, 'Snag not found', 404); return s }
  const raise = (b) => tx(() => { const site = get('SELECT * FROM sites WHERE id=?', String(b.site)); must(site, 'Which site?', 404); run('INSERT INTO snags(id,site,ref,room,what,urgent,raised) VALUES(?,?,?,?,?,?,?)', id(), site.id, site.next, str(b.room, 'Room', 40), str(b.what, 'What is wrong', 200), b.urgent ? 1 : 0, today()); run('UPDATE sites SET next=next+1 WHERE id=?', site.id); return { ref: site.next } })
  const assign = (sid, b) => tx(() => { const s = one(sid); must(!s.checked, 'That one is closed', 409); const t = get('SELECT * FROM trades WHERE id=?', String(b.trade)); must(t, 'Pick a trade', 404); const due = b.due ? day(b.due) : addDays(today(), 7); run("UPDATE snags SET trade=?, due=?, state='assigned' WHERE id=?", t.id, due, s.id); if (t.contact) notify(t.contact, `Snag ${s.ref} for you, by ${due}`, `/?trade=${t.token}`) })
  const fixed = (sid, note) => { const s = one(sid); must(s.state === 'assigned', 'It is not waiting on anyone', 409); run("UPDATE snags SET state='fixed', note=? WHERE id=?", text(note, 200), s.id); emit('snag.fixed', { ref: s.ref }) }
  // A fix is only closed after someone on site has looked; otherwise it goes back.
  const check = (sid, b, user) => tx(() => { const s = one(sid); must(s.state === 'fixed' && !s.checked, 'Nothing to check', 409); if (b.pass) run('UPDATE snags SET checked=? WHERE id=?', today(), s.id); else run("UPDATE snags SET state='assigned', note=? WHERE id=?", 'Sent back: ' + str(b.why, 'Why', 150), s.id); audit(user.name, `${b.pass ? 'passed' : 'sent back'} snag ${s.ref}`) })

  route('GET', '/api/walk', 'staff', () => ({ today: today(), sites: sites(), trades: trades(), snags: snags() }))
  route('POST', '/api/sites', 'staff', ({ body }) => { const name = str(body.name, 'Site', 60); must(!get('SELECT 1 FROM sites WHERE name=?', name), 'Already there', 409); run('INSERT INTO sites(id,name) VALUES(?,?)', id(), name) })
  route('POST', '/api/trades', 'staff', ({ body }) => { const name = str(body.name, 'Trade', 60); must(!get('SELECT 1 FROM trades WHERE name=?', name), 'Already there', 409); run('INSERT INTO trades VALUES(?,?,?,?)', id(), id() + id(), name, text(body.contact, 80)) })
  route('POST', '/api/snags', 'staff', ({ body }) => raise(body))
  route('POST', '/api/snags/:id/assign', 'staff', ({ params, body }) => assign(params.id, body))
  route('POST', '/api/snags/:id/fixed', 'staff', ({ params, body }) => fixed(params.id, body.note))
  route('POST', '/api/snags/:id/check', 'staff', ({ params, body, user }) => check(params.id, body, user))
  route('DELETE', '/api/snags/:id', 'owner', ({ params, user }) => { const s = one(params.id); run('DELETE FROM snags WHERE id=?', s.id); audit(user.name, `deleted snag ${s.ref}`) })
  route('GET', '/api/export/:site', 'staff', ({ params }) => ({ rows: [['ref', 'room', 'fault', 'urgent', 'trade', 'raised', 'due', 'state', 'checked', 'note'], ...all('SELECT * FROM snags WHERE site=? ORDER BY ref', params.site).map(view).map((s) => [s.ref, s.room, s.what, s.urgent ? 'yes' : '', s.trade_name ?? '', s.raised, s.due ?? '', s.stage, s.checked ?? '', s.note])] }))

  const trade = (token) => { const t = get('SELECT * FROM trades WHERE token=?', token); must(t, 'Not found', 404); return t }
  const tradeView = (t) => ({ company: setting('company'), name: t.name, snags: all("SELECT * FROM snags WHERE trade=? AND state='assigned' ORDER BY urgent DESC, due", t.id).map(view).map(({ id: sid, ref, site_name, room, what, due, late, urgent, note }) => ({ id: sid, ref, site_name, room, what, due, late, urgent, note })) })
  route('GET', '/api/public/trade/:token', 'anyone', ({ params, req }) => { limit('snag:' + req.socket.remoteAddress, 60); return tradeView(trade(params.token)) })
  route('POST', '/api/public/trade/:token/fixed', 'anyone', ({ params, body, req }) => { limit('snagw:' + req.socket.remoteAddress, 60); const t = trade(params.token); must(get('SELECT 1 FROM snags WHERE id=? AND trade=?', String(body.snag), t.id), 'Not your snag', 404); fixed(body.snag, body.note); return tradeView(t) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_snags', description: 'Snags not yet closed, with trade and lateness', inputSchema: object({}), run: () => snags().filter((s) => !s.checked).map(({ site_name, ref, room, what, trade_name, due, stage, late }) => ({ site: site_name, ref, room, what, trade: trade_name, due, stage, late })) },
    { name: 'log_snag', description: 'Log a fault on a site by name', inputSchema: object({ site: { type: 'string' }, room: { type: 'string' }, what: { type: 'string' } }, ['site', 'room', 'what']), run: (a) => { const s = sites().find((x) => x.name.toLowerCase() === String(a.site).toLowerCase()); must(s, 'No site by that name', 404); return raise({ ...a, site: s.id }) } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Snagit List is running: http://localhost:${await build().listen()}`)
