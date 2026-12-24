// Foxglove Interiors: rooms that look like you live there. A visit, a mood board
// and a line by line budget the client approves item by item, with what they
// already own kept in, then ordering and arrivals tracked.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, client TEXT NOT NULL, email TEXT NOT NULL, address TEXT NOT NULL, room TEXT NOT NULL, love TEXT NOT NULL, budget INTEGER NOT NULL, visit TEXT NOT NULL, mood TEXT NOT NULL DEFAULT '', colours TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'visit');
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE, name TEXT NOT NULL, supplier TEXT NOT NULL, price INTEGER NOT NULL, keep INTEGER NOT NULL, answer TEXT NOT NULL DEFAULT 'asked', state TEXT NOT NULL DEFAULT 'proposed', due TEXT);
`
export const ROOMS = ['Room consultation', 'Living room', 'Bedroom', 'Home office', 'Colour plan', 'Styling day', 'Full renovation']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'foxglove-interiors', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3337), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { studio: 'Foxglove Interiors', currency: 'GBP' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio', 'currency'] })
  const today = () => isoDay(now())
  const visits = () => { const out = []; for (let i = 3; out.length < 10 && i < 40; i++) { const d = addDays(today(), i); if ([0, 6].includes(new Date(d + 'T12:00:00').getDay())) continue; if (!get('SELECT 1 FROM rooms WHERE visit=?', d)) out.push(d) } return out }
  const room = (rid) => { const r = get('SELECT * FROM rooms WHERE id=?', String(rid)); must(r, 'Room not found', 404); return r }
  const items = (r) => all('SELECT id, name, supplier, price, keep, answer, state, due FROM items WHERE room=? ORDER BY rowid', r.id)
  // What the client owns already costs nothing; refused lines drop out.
  const spend = (list) => ({ proposed: list.filter((i) => !i.keep && i.answer !== 'no').reduce((n, i) => n + i.price, 0), approved: list.filter((i) => !i.keep && i.answer === 'yes').reduce((n, i) => n + i.price, 0) })
  const view = (r) => { const { token, ...rest } = r; const list = items(r); return { ...rest, items: list, spend: spend(list), late: list.filter((i) => i.state === 'ordered' && i.due < today()).length } }
  const enquire = (b) => tx(() => { must(ROOMS.includes(b.room), 'Which room?'); must(visits().includes(b.visit), 'That day has gone', 409); const token = id() + id(), mail = email(b.email); run('INSERT INTO rooms(id,token,client,email,address,room,love,budget,visit) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, str(b.client, 'Your name', 80), mail, str(b.address, 'Address', 200), b.room, str(b.love, 'What you love already', 600), int(b.budget, 'Budget', 0, 1e9), b.visit); notify(mail, `We will visit on ${b.visit}`, 'Leave it as it is. That is what we want to see.'); emit('visit.booked', { date: b.visit }); return { token } })
  const move = (rid, b, user) => tx(() => {
    const r = room(rid)
    must(r.state !== 'closed', 'Closed', 409)
    if (b.what === 'mood') { const colours = String(b.colours || '').split(/[\s,]+/).filter(Boolean); must(colours.length <= 6 && colours.every((c) => /^#[0-9a-fA-F]{6}$/.test(c)), 'Colours as up to six codes like #a0522d'); run("UPDATE rooms SET mood=?, colours=?, state=CASE WHEN state='visit' THEN 'board' ELSE state END WHERE id=?", str(b.mood, 'The idea', 2000), colours.join(' '), r.id) }
    else if (b.what === 'item') { const keep = b.keep === true || b.keep === 'on'; run('INSERT INTO items(id,room,name,supplier,price,keep,answer) VALUES(?,?,?,?,?,?,?)', id(), r.id, str(b.name, 'Item', 120), keep ? 'Yours already' : str(b.supplier, 'Supplier', 80), keep ? 0 : int(b.price, 'Price', 0, 1e8), keep ? 1 : 0, keep ? 'yes' : 'asked') }
    else if (b.what === 'send') { must(r.mood && items(r).some((i) => i.answer === 'asked'), 'Add the board and something to approve', 409); run("UPDATE rooms SET state='approving' WHERE id=?", r.id); notify(r.email, 'Your board and budget', 'Say yes or no to each line.') }
    else if (b.what === 'order' || b.what === 'arrived' || b.what === 'remove') { const i = get('SELECT * FROM items WHERE id=? AND room=?', String(b.item), r.id); must(i, 'Item not found', 404)
      if (b.what === 'remove') { must(i.state === 'proposed', 'Already ordered', 409); run('DELETE FROM items WHERE id=?', i.id) }
      else if (b.what === 'order') { must(!i.keep && i.answer === 'yes' && i.state === 'proposed', 'Only approved items are ordered', 409); const due = day(b.due); must(due >= today(), 'When is it due?'); run("UPDATE items SET state='ordered', due=? WHERE id=?", due, i.id); run("UPDATE rooms SET state='ordering' WHERE id=?", r.id) }
      else { must(i.state === 'ordered', 'Not on order', 409); run("UPDATE items SET state='arrived' WHERE id=?", i.id); if (!get("SELECT 1 FROM items WHERE room=? AND answer='yes' AND keep=0 AND state<>'arrived'", r.id)) { run("UPDATE rooms SET state='install' WHERE id=?", r.id); notify(r.email, 'Everything is in', 'Let us pick an install day.') } } }
    else { must(b.what === 'close', 'Unknown action'); run("UPDATE rooms SET state='closed' WHERE id=?", r.id) }
    audit(user.name, `${b.what} ${r.address}`)
  })
  const own = (token) => { const r = get('SELECT * FROM rooms WHERE token=?', token); must(r, 'Not found', 404); return r }
  const theirs = (r) => { const { id: _, email: __, ...v } = view(r); return { studio: setting('studio'), currency: setting('currency'), ...v, ...(['visit', 'board'].includes(r.state) ? { items: [], mood: '', colours: '' } : {}) } }

  route('GET', '/api/public/studio', 'anyone', () => ({ studio: setting('studio'), currency: setting('currency'), rooms: ROOMS, visits: visits() }))
  route('POST', '/api/public/rooms', 'anyone', ({ body, req }) => { limit('r:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/room/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/room/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 100); const r = own(params.token); tx(() => { must(['yes', 'no'].includes(body.what) && r.state === 'approving', 'Nothing to answer', 409); const i = get('SELECT * FROM items WHERE id=? AND room=? AND keep=0', String(body.item), r.id); must(i && i.state === 'proposed', 'Already ordered', 409); run('UPDATE items SET answer=? WHERE id=?', body.what, i.id); emit('item.answered', { answer: body.what }) }); return theirs(own(params.token)) })
  route('GET', '/api/office', 'staff', () => ({ today: today(), currency: setting('currency'), rooms: all("SELECT * FROM rooms WHERE state<>'closed' ORDER BY visit").map(view) }))
  route('POST', '/api/rooms/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'orders_due', description: 'Items on order with their due date. No client names.', inputSchema: object({}), run: () => all("SELECT name, supplier, due FROM items WHERE state='ordered' ORDER BY due").map((i) => ({ ...i, late: i.due < today() })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Foxglove Interiors is running: http://localhost:${await build().listen()}`)
