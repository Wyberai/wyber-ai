// Caseboard: legal matters. Conflict check before a matter opens, deadlines that
// cannot be quietly lost, timed work, and bills that lock the time they charge.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS matters(n INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, client TEXT NOT NULL, other_party TEXT NOT NULL DEFAULT '', area TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'intake', lawyer_id TEXT, rate INTEGER NOT NULL, opened TEXT NOT NULL, closed TEXT, conflict_note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS deadlines(id TEXT PRIMARY KEY, matter INTEGER NOT NULL REFERENCES matters(n), title TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, done_by TEXT, done_at INTEGER);
CREATE TABLE IF NOT EXISTS time(id TEXT PRIMARY KEY, matter INTEGER NOT NULL REFERENCES matters(n), user_id TEXT NOT NULL, date TEXT NOT NULL, minutes INTEGER NOT NULL, note TEXT NOT NULL, rate INTEGER NOT NULL, bill_id TEXT);
CREATE TABLE IF NOT EXISTS bills(id TEXT PRIMARY KEY, number INTEGER NOT NULL, matter INTEGER NOT NULL REFERENCES matters(n), date TEXT NOT NULL, total INTEGER NOT NULL, paid TEXT);
CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, matter INTEGER NOT NULL REFERENCES matters(n), who TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
`
const STAGES = ['intake', 'active', 'hearing', 'closed']

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'caseboard', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3011), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => defaults(run, { firm: 'Marlow & Reed', currency: 'USD', rate: '22000' }) })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['firm', 'currency', 'rate'], onRemove: (uid) => run("UPDATE matters SET lawyer_id=NULL WHERE lawyer_id=? AND stage<>'closed'", uid) })
  const today = () => isoDay(now())

  const matter = (n) => { const m = get('SELECT m.*, u.name lawyer FROM matters m LEFT JOIN users u ON u.id=m.lawyer_id WHERE m.n=?', Number(n)); must(m, 'Matter not found', 404); return m }

  // Has the firm ever acted for the other side, or against this client?
  function conflicts(client, other) {
    const like = (name) => `%${String(name).trim().replace(/[%_]/g, '')}%`
    const hits = []
    if (other?.trim().length > 2) hits.push(...all('SELECT n, title, client name, \'client\' side FROM matters WHERE client LIKE ?', like(other)))
    if (client?.trim().length > 2) hits.push(...all("SELECT n, title, other_party name, 'opposing' side FROM matters WHERE other_party LIKE ?", like(client)))
    return hits
  }

  function open(body) {
    const client = str(body.client, 'Client', 120), other = text(body.other, 120)
    const found = conflicts(client, other)
    const note = text(body.conflictNote, 500)
    must(!found.length || note.trim(), `Possible conflict with ${found.map((f) => `#${f.n} (${f.name} was ${f.side})`).join(', ')}. Record why you may act.`, 409)
    const r = run('INSERT INTO matters(title,client,other_party,area,lawyer_id,rate,opened,conflict_note) VALUES(?,?,?,?,?,?,?,?)', str(body.title, 'Title', 160), client, other, str(body.area, 'Practice area', 60), body.lawyerId || null, int(body.rate ?? setting('rate'), 'Hourly rate', 0, 1e7), today(), found.length ? note : '')
    emit('matter.opened', { number: Number(r.lastInsertRowid) })
    return { number: Number(r.lastInsertRowid) }
  }

  function change(n, body, user) {
    const m = matter(n)
    const stage = body.stage ?? m.stage
    must(STAGES.includes(stage), 'Unknown stage')
    if (stage === 'closed' && m.stage !== 'closed') {
      const due = get('SELECT COUNT(*) n FROM deadlines WHERE matter=? AND done_at IS NULL', m.n).n
      must(!due, `Complete the ${due} open deadline(s) first`, 409)
      must(!get('SELECT 1 FROM time WHERE matter=? AND bill_id IS NULL', m.n), 'Bill or delete the unbilled time first', 409)
    }
    run('UPDATE matters SET stage=?, lawyer_id=?, closed=? WHERE n=?', stage, body.lawyerId === undefined ? m.lawyer_id : body.lawyerId || null, stage === 'closed' ? m.closed ?? today() : null, m.n)
    if (stage !== m.stage) audit(user.name, `matter ${m.n}: ${m.stage} to ${stage}`)
  }

  function addDeadline(n, body) {
    const m = matter(n)
    must(m.stage !== 'closed', 'This matter is closed', 409)
    run('INSERT INTO deadlines(id,matter,title,date,kind) VALUES(?,?,?,?,?)', id(), m.n, str(body.title, 'What is due', 160), day(body.date), ['court', 'filing', 'internal'].includes(body.kind) ? body.kind : 'internal')
  }
  const deadlines = (days) => all('SELECT d.id, d.matter, d.title, d.date, d.kind, m.title matterTitle, m.client, u.name lawyer FROM deadlines d JOIN matters m ON m.n=d.matter LEFT JOIN users u ON u.id=m.lawyer_id WHERE d.done_at IS NULL AND d.date<=? ORDER BY d.date', addDays(today(), days)).map((d) => ({ ...d, overdue: d.date < today() }))

  function logTime(n, body, user) {
    const m = matter(n)
    must(m.stage !== 'closed', 'This matter is closed', 409)
    must(!user.viaKey, 'Time belongs to a person', 403)
    const date = body.date ? day(body.date) : today()
    must(date <= today(), 'You cannot record time in the future')
    // Billed in six-minute units, always rounded up.
    const minutes = Math.ceil(int(body.minutes, 'Minutes', 1, 1440) / 6) * 6
    run('INSERT INTO time(id,matter,user_id,date,minutes,note,rate) VALUES(?,?,?,?,?,?,?)', id(), m.n, user.id, date, minutes, str(body.note, 'What you did', 300), m.rate)
  }

  const bill = (n, user) => tx(() => {
    const m = matter(n)
    const rows = all('SELECT minutes, rate FROM time WHERE matter=? AND bill_id IS NULL', m.n)
    must(rows.length, 'There is no unbilled time', 409)
    const bid = id(), number = (get('SELECT MAX(number) x FROM bills').x ?? 1000) + 1
    const total = rows.reduce((s, r) => s + Math.round(r.minutes / 60 * r.rate), 0)
    run('INSERT INTO bills(id,number,matter,date,total) VALUES(?,?,?,?,?)', bid, number, m.n, today(), total)
    run('UPDATE time SET bill_id=? WHERE matter=? AND bill_id IS NULL', bid, m.n)
    audit(user.name, `bill ${number} for matter ${m.n}`)
    emit('bill.created', { number, total })
    return { number, total }
  })

  const list = () => all(`SELECT m.n, m.title, m.client, m.area, m.stage, m.lawyer_id lawyerId, u.name lawyer,
    (SELECT MIN(date) FROM deadlines d WHERE d.matter=m.n AND d.done_at IS NULL) nextDate,
    (SELECT COALESCE(SUM(ROUND(minutes*rate/60.0)),0) FROM time t WHERE t.matter=m.n AND t.bill_id IS NULL) unbilled FROM matters m LEFT JOIN users u ON u.id=m.lawyer_id ORDER BY m.n DESC`)

  route('GET', '/api/matters', 'staff', list)
  route('POST', '/api/matters', 'staff', ({ body }) => open(body))
  route('GET', '/api/conflicts', 'staff', ({ query }) => conflicts(query.client, query.other))
  route('GET', '/api/matters/:n', 'staff', ({ params }) => { const m = matter(params.n); return { ...m,
    deadlines: all('SELECT d.id, d.title, d.date, d.kind, d.done_at doneAt, u.name doneBy FROM deadlines d LEFT JOIN users u ON u.id=d.done_by WHERE d.matter=? ORDER BY d.date', m.n),
    time: all('SELECT t.id, t.date, t.minutes, t.note, t.rate, t.bill_id billId, u.name FROM time t JOIN users u ON u.id=t.user_id WHERE t.matter=? ORDER BY t.date DESC', m.n),
    bills: all('SELECT id, number, date, total, paid FROM bills WHERE matter=? ORDER BY number DESC', m.n),
    notes: all('SELECT who, body, at FROM notes WHERE matter=? ORDER BY at', m.n) } })
  route('PATCH', '/api/matters/:n', 'staff', ({ params, body, user }) => change(params.n, body, user))
  route('POST', '/api/matters/:n/deadlines', 'staff', ({ params, body }) => addDeadline(params.n, body))
  route('POST', '/api/deadlines/:id/done', 'staff', ({ params, user }) => { const d = get('SELECT * FROM deadlines WHERE id=? AND done_at IS NULL', params.id); must(d, 'Deadline not found or already done', 404); run('UPDATE deadlines SET done_at=?, done_by=? WHERE id=?', now().getTime(), user.viaKey ? null : user.id, d.id); audit(user.name, `completed “${d.title}” on matter ${d.matter}`) })
  route('GET', '/api/deadlines', 'staff', () => deadlines(30))
  route('POST', '/api/matters/:n/time', 'staff', ({ params, body, user }) => logTime(params.n, body, user))
  route('DELETE', '/api/time/:id', 'staff', ({ params, user }) => { const t = get('SELECT * FROM time WHERE id=?', params.id); must(t && (user.role === 'owner' || t.user_id === user.id), 'Entry not found', 404); must(!t.bill_id, 'Billed time cannot be changed', 409); run('DELETE FROM time WHERE id=?', t.id) })
  route('POST', '/api/matters/:n/notes', 'staff', ({ params, body, user }) => { run('INSERT INTO notes VALUES(?,?,?,?,?)', id(), matter(params.n).n, user.name, str(body.body, 'Note', 4000), now().getTime()) })
  route('POST', '/api/matters/:n/bill', 'owner', ({ params, user }) => bill(params.n, user))
  route('POST', '/api/bills/:id/paid', 'owner', ({ params }) => { must(get('SELECT 1 FROM bills WHERE id=? AND paid IS NULL', params.id), 'Bill not found or already paid', 404); run('UPDATE bills SET paid=? WHERE id=?', today(), params.id) })
  route('GET', '/api/report', 'owner', () => ({
    open: get("SELECT COUNT(*) n FROM matters WHERE stage<>'closed'").n,
    unbilled: list().reduce((s, m) => s + m.unbilled, 0),
    owed: get('SELECT COALESCE(SUM(total),0) n FROM bills WHERE paid IS NULL').n,
    collected: get('SELECT COALESCE(SUM(total),0) n FROM bills WHERE paid IS NOT NULL').n,
    hoursByPerson: all('SELECT u.name, ROUND(SUM(t.minutes)/60.0,1) value FROM time t JOIN users u ON u.id=t.user_id WHERE t.date>=? GROUP BY u.id ORDER BY value DESC', addDays(today(), -30)),
    byArea: all("SELECT area name, COUNT(*) value FROM matters WHERE stage<>'closed' GROUP BY area ORDER BY value DESC"),
    bills: all('SELECT b.id, b.number, b.date, b.total, b.paid, m.client, m.title FROM bills b JOIN matters m ON m.n=b.matter ORDER BY b.number DESC LIMIT 200'),
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, i = { type: 'integer' }
  tools.push(
    { name: 'upcoming_deadlines', description: 'Open deadlines in the next 30 days, overdue first', inputSchema: object({}), run: () => deadlines(30) },
    { name: 'list_matters', description: 'All matters with stage and next deadline', inputSchema: object({}), run: () => list() },
    { name: 'check_conflict', description: 'Check a client and opposing party against past matters', inputSchema: object({ client: s, other: s }), run: (a) => conflicts(a.client, a.other) },
    { name: 'add_deadline', description: 'Add a deadline (kind: court, filing or internal)', inputSchema: object({ number: i, title: s, date: s, kind: s }, ['number', 'title', 'date']), run: (a) => { addDeadline(a.number, a); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Caseboard is running: http://localhost:${await build().listen()}`)
