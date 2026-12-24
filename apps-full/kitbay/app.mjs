// Kitbay: equipment loans. Bookings that cannot overlap, scan-style check out
// and back, condition on return, repairs that block booking, late items.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, tag TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, broken TEXT NOT NULL DEFAULT '', retired INTEGER NOT NULL DEFAULT 0, max_days INTEGER NOT NULL DEFAULT 7);
CREATE TABLE IF NOT EXISTS loans(id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES items(id), user_id TEXT NOT NULL, borrower TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL, out_at TEXT, back_at TEXT, condition TEXT NOT NULL DEFAULT '', cancelled INTEGER NOT NULL DEFAULT 0, purpose TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS repairs(id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES items(id), fault TEXT NOT NULL, reported TEXT NOT NULL, fixed TEXT, cost INTEGER NOT NULL DEFAULT 0);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kitbay', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3023), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { organisation: 'Northside Media Lab' })
      if (process.env.SAMPLE === 'off') return
      for (const [i, tag, name, category, value, days] of [[1, 'CAM-01', 'Cinema camera A', 'Cameras', 320000, 5], [2, 'CAM-02', 'Cinema camera B', 'Cameras', 320000, 5], [3, 'MIC-01', 'Shotgun microphone', 'Audio', 42000, 7], [4, 'LGT-01', 'LED panel kit', 'Lighting', 68000, 7], [5, 'TRI-01', 'Fluid head tripod', 'Support', 39000, 14]]) run('INSERT OR IGNORE INTO items(id,tag,name,category,value,max_days) VALUES(?,?,?,?,?,?)', 'i' + i, tag, name, category, value, days)
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['organisation'] })
  const today = () => isoDay(now())

  const item = (iid) => { const i = get('SELECT * FROM items WHERE id=? OR tag=?', String(iid), String(iid).toUpperCase()); must(i, 'No item has that tag', 404); return i }
  const live = 'cancelled=0 AND back_at IS NULL'
  // An item still out past its date stays unavailable until it actually comes back.
  const clash = (iid, from, to, except = '') => get(`SELECT * FROM loans WHERE item_id=? AND id<>? AND ${live} AND from_date<=? AND (CASE WHEN out_at IS NOT NULL AND to_date<? THEN ? ELSE to_date END)>=?`, iid, except, to, today(), '9999-12-31', from)
  const items = () => all('SELECT * FROM items WHERE retired=0 ORDER BY category, tag').map((i) => {
    const out = get(`SELECT borrower, to_date due FROM loans WHERE item_id=? AND out_at IS NOT NULL AND back_at IS NULL`, i.id)
    const next = get(`SELECT borrower, from_date FROM loans WHERE item_id=? AND ${live} AND out_at IS NULL AND to_date>=? ORDER BY from_date`, i.id, today())
    return { ...i, state: i.broken ? 'in repair' : out ? (out.due < today() ? 'late' : 'out') : next?.from_date <= today() ? 'reserved' : 'available', with: out?.borrower ?? null, due: out?.due ?? null, next: next ?? null }
  })
  function book(b, user) {
    return tx(() => {
      const i = item(b.itemId)
      must(!i.retired && !i.broken, i.broken ? `${i.name} is waiting for repair` : 'That item is retired', 409)
      const from = day(b.from), to = day(b.to)
      must(from >= today() && to >= from, 'Choose dates from today onwards')
      must((new Date(to) - new Date(from)) / 864e5 + 1 <= i.max_days, `${i.name} can be borrowed for ${i.max_days} days at most`)
      const c = clash(i.id, from, to)
      must(!c, `Already booked by ${c?.borrower} ${c?.from_date} to ${c?.to_date}`, 409)
      const late = get(`SELECT COUNT(*) n FROM loans WHERE user_id=? AND out_at IS NOT NULL AND back_at IS NULL AND to_date<?`, user.id, today()).n
      must(!late, 'Return your late item before booking another', 409)
      const borrower = user.role === 'owner' && b.borrower ? str(b.borrower, 'Borrower', 120) : user.name
      const lid = id()
      run('INSERT INTO loans(id,item_id,user_id,borrower,from_date,to_date,purpose) VALUES(?,?,?,?,?,?,?)', lid, i.id, user.id, borrower, from, to, text(b.purpose, 300))
      return { id: lid }
    })
  }
  // Scanning a tag does the obvious thing: hand it out, or take it back.
  const scan = (tag, b, user) => tx(() => {
    const i = item(tag)
    const out = get('SELECT * FROM loans WHERE item_id=? AND out_at IS NOT NULL AND back_at IS NULL', i.id)
    if (out) {
      const fault = text(b.fault, 500)
      run('UPDATE loans SET back_at=?, condition=? WHERE id=?', today(), fault || 'good', out.id)
      if (fault) report(i.id, fault, user)
      return { action: 'returned', item: i.name, borrower: out.borrower, late: Math.max(0, Math.round((new Date(today()) - new Date(out.to_date)) / 864e5)) }
    }
    must(!i.broken, `${i.name} is waiting for repair`, 409)
    const due = get(`SELECT * FROM loans WHERE item_id=? AND ${live} AND from_date<=? AND to_date>=? ORDER BY from_date`, i.id, today(), today())
    must(due, `${i.name} has no booking for today. Book it first.`, 409)
    run('UPDATE loans SET out_at=? WHERE id=?', today(), due.id)
    return { action: 'handed out', item: i.name, borrower: due.borrower, due: due.to_date }
  })
  function report(iid, fault, user) {
    run('UPDATE items SET broken=? WHERE id=?', fault, iid)
    run('INSERT INTO repairs(id,item_id,fault,reported) VALUES(?,?,?,?)', id(), iid, fault, today())
    const i = item(iid)
    for (const l of all(`SELECT l.*, u.email FROM loans l JOIN users u ON u.id=l.user_id WHERE l.item_id=? AND ${live} AND l.out_at IS NULL`, iid)) notify(l.email, `${i.name} is faulty`, `Your booking from ${l.from_date} may need another item.`)
    audit(user.name, `fault on ${i.tag}`)
    emit('item.faulty', { tag: i.tag, fault })
  }

  route('GET', '/api/items', 'staff', items)
  route('POST', '/api/items', 'owner', ({ body }) => { const tag = str(body.tag, 'Tag', 20).toUpperCase(); must(!get('SELECT 1 FROM items WHERE tag=?', tag), 'That tag is in use', 409); run('INSERT INTO items(id,tag,name,category,value,max_days) VALUES(?,?,?,?,?,?)', id(), tag, str(body.name, 'Name', 120), str(body.category, 'Category', 60), int(body.value ?? 0, 'Value', 0, 1e10), int(body.maxDays ?? 7, 'Longest loan', 1, 365)) })
  route('DELETE', '/api/items/:id', 'owner', ({ params }) => { const i = item(params.id); must(!get('SELECT 1 FROM loans WHERE item_id=? AND out_at IS NOT NULL AND back_at IS NULL', i.id), 'It is out on loan', 409); run('UPDATE items SET retired=1 WHERE id=?', i.id); run(`UPDATE loans SET cancelled=1 WHERE item_id=? AND out_at IS NULL`, i.id) })
  route('GET', '/api/loans', 'staff', () => all(`SELECT l.*, i.name item, i.tag FROM loans l JOIN items i ON i.id=l.item_id WHERE l.cancelled=0 ORDER BY l.from_date DESC LIMIT 500`))
  route('POST', '/api/loans', 'staff', ({ body, user }) => book(body, user))
  route('DELETE', '/api/loans/:id', 'staff', ({ params, user }) => { const l = get('SELECT * FROM loans WHERE id=?', params.id); must(l && (user.role === 'owner' || l.user_id === user.id), 'Booking not found', 404); must(!l.out_at, 'It has already been collected', 409); run('UPDATE loans SET cancelled=1 WHERE id=?', l.id) })
  route('POST', '/api/scan', 'staff', ({ body, user }) => scan(str(body.tag, 'Tag', 40), body, user))
  route('POST', '/api/items/:id/fault', 'staff', ({ params, body, user }) => tx(() => report(item(params.id).id, str(body.fault, 'What is wrong', 500), user)))
  route('GET', '/api/repairs', 'staff', () => all('SELECT r.*, i.name item, i.tag FROM repairs r JOIN items i ON i.id=r.item_id ORDER BY r.fixed IS NOT NULL, r.reported DESC'))
  route('POST', '/api/repairs/:id/fixed', 'owner', ({ params, body, user }) => tx(() => { const r = get('SELECT * FROM repairs WHERE id=? AND fixed IS NULL', params.id); must(r, 'Repair not found', 404); run('UPDATE repairs SET fixed=?, cost=? WHERE id=?', today(), int(body.cost ?? 0, 'Cost', 0, 1e10), r.id); if (!get('SELECT 1 FROM repairs WHERE item_id=? AND fixed IS NULL', r.item_id)) run("UPDATE items SET broken='' WHERE id=?", r.item_id); audit(user.name, 'repair finished') }))
  route('GET', '/api/week', 'staff', ({ query }) => {
    const from = query.from ? day(query.from) : today()
    const days = Array.from({ length: 14 }, (_, n) => addDays(from, n))
    return { days, rows: all('SELECT id, tag, name, broken FROM items WHERE retired=0 ORDER BY category, tag').map((i) => ({ ...i, cells: days.map((d) => get(`SELECT borrower, out_at FROM loans WHERE item_id=? AND ${live} AND from_date<=? AND (CASE WHEN out_at IS NOT NULL AND to_date<? THEN '9999-12-31' ELSE to_date END)>=?`, i.id, d, today(), d) ?? null) })) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'equipment', description: 'Every item with where it is now', inputSchema: object({}), run: () => items() },
    { name: 'book_item', description: 'Book by id or tag from one date to another (YYYY-MM-DD)', inputSchema: object({ itemId: s, from: s, to: s, borrower: s, purpose: s }, ['itemId', 'from', 'to']), run: (a, _, user) => book(a, user) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kitbay is running: http://localhost:${await build().listen()}`)
