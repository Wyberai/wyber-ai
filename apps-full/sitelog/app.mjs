// Sitelog: building site inspections. Checklists, photos, defects with due
// dates, a daily diary that cannot be rewritten, and sign-off only when clear.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS templates(id TEXT PRIMARY KEY, name TEXT NOT NULL, checks TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inspections(id TEXT PRIMARY KEY, area TEXT NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL, inspector_id TEXT, stage TEXT NOT NULL DEFAULT 'scheduled', signed_by TEXT, signed_at INTEGER);
CREATE TABLE IF NOT EXISTS results(inspection_id TEXT NOT NULL REFERENCES inspections(id), position INTEGER NOT NULL, label TEXT NOT NULL, outcome TEXT, note TEXT NOT NULL DEFAULT '', PRIMARY KEY(inspection_id, position));
CREATE TABLE IF NOT EXISTS defects(n INTEGER PRIMARY KEY AUTOINCREMENT, inspection_id TEXT NOT NULL REFERENCES inspections(id), what TEXT NOT NULL, trade TEXT NOT NULL, priority TEXT NOT NULL, due TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', fix_note TEXT NOT NULL DEFAULT '', raised TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, defect INTEGER NOT NULL REFERENCES defects(n), stage TEXT NOT NULL, data TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS diary(id TEXT PRIMARY KEY, date TEXT NOT NULL, weather TEXT NOT NULL, workers INTEGER NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
const DUE = { urgent: 1, high: 7, normal: 21 }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sitelog', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3032), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { site: 'Canal Wharf, Block B' })
      if (process.env.SAMPLE === 'off') return
      for (const t of [['t1', 'Before plasterboard', ['Cables clipped and protected', 'Pipework pressure tested', 'Insulation continuous', 'Fire stopping in place']], ['t2', 'Roof handover', ['Membrane lapped correctly', 'Outlets clear', 'Edge protection fitted', 'Flashings sealed']]]) run('INSERT OR IGNORE INTO templates VALUES(?,?,?)', t[0], t[1], JSON.stringify(t[2]))
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['site'] })
  const today = () => isoDay(now())

  const inspection = (iid) => { const i = get('SELECT i.*, u.name inspector FROM inspections i LEFT JOIN users u ON u.id=i.inspector_id WHERE i.id=?', String(iid)); must(i, 'Inspection not found', 404); return i }
  const defect = (n) => { const d = get('SELECT * FROM defects WHERE n=?', Number(n)); must(d, 'Defect not found', 404); return d }
  const results = (iid) => all('SELECT position, label, outcome, note FROM results WHERE inspection_id=? ORDER BY position', iid)
  const defects = (where = '', ...a) => all(`SELECT d.*, i.area, (SELECT COUNT(*) FROM photos p WHERE p.defect=d.n) photos FROM defects d JOIN inspections i ON i.id=d.inspection_id ${where} ORDER BY d.state='closed', d.due`, ...a).map((d) => ({ ...d, overdue: d.state !== 'closed' && d.due < today() }))
  const list = () => all('SELECT id FROM inspections ORDER BY date DESC').map((x) => { const i = inspection(x.id); return { ...i, open: get("SELECT COUNT(*) n FROM defects WHERE inspection_id=? AND state<>'closed'", i.id).n, failed: get("SELECT COUNT(*) n FROM results WHERE inspection_id=? AND outcome='fail'", i.id).n } })

  const schedule = (b) => tx(() => {
    const t = get('SELECT * FROM templates WHERE id=?', String(b.templateId))
    must(t, 'Choose a checklist')
    const iid = id()
    run('INSERT INTO inspections(id,area,name,date,inspector_id) VALUES(?,?,?,?,?)', iid, str(b.area, 'Area', 120), t.name, day(b.date), b.inspectorId || null)
    JSON.parse(t.checks).forEach((label, i) => run('INSERT INTO results(inspection_id,position,label) VALUES(?,?,?)', iid, i, label))
    return { id: iid }
  })
  const answer = (iid, b) => tx(() => {
    const i = inspection(iid)
    must(i.stage !== 'signed off', 'This inspection is signed off', 409)
    must(['pass', 'fail', 'na'].includes(b.outcome), 'Pass, fail or not applicable')
    const note = text(b.note, 500)
    must(b.outcome !== 'fail' || note, 'Say what failed')
    must(run('UPDATE results SET outcome=?, note=? WHERE inspection_id=? AND position=?', b.outcome, note, i.id, int(b.position, 'Check', 0, 200)).changes, 'No such check', 404)
    const left = get('SELECT COUNT(*) n FROM results WHERE inspection_id=? AND outcome IS NULL', i.id).n
    run('UPDATE inspections SET stage=? WHERE id=?', left ? 'walked' : get("SELECT 1 FROM results WHERE inspection_id=? AND outcome='fail'", i.id) ? 'actions open' : 'walked', i.id)
  })
  const raise = (iid, b) => tx(() => {
    const i = inspection(iid)
    must(i.stage !== 'signed off', 'This inspection is signed off', 409)
    must(DUE[b.priority], 'Choose a priority')
    const r = run('INSERT INTO defects(inspection_id,what,trade,priority,due,raised) VALUES(?,?,?,?,?,?)', i.id, str(b.what, 'What is wrong', 300), str(b.trade, 'Trade', 60), b.priority, b.due ? day(b.due) : addDays(today(), DUE[b.priority]), today())
    run("UPDATE inspections SET stage='actions open' WHERE id=?", i.id)
    emit('defect.raised', { number: Number(r.lastInsertRowid), priority: b.priority })
    return { number: Number(r.lastInsertRowid) }
  })
  const addPhoto = (n, b, user) => {
    const d = defect(n)
    const data = String(b.data ?? '')
    must(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data) && data.length < 190000, 'Attach a photo under 140 KB')
    must(get('SELECT COUNT(*) n FROM photos WHERE defect=?', d.n).n < 8, 'Eight photos is the limit', 409)
    run('INSERT INTO photos VALUES(?,?,?,?,?,?)', id(), d.n, d.state === 'open' ? 'before' : 'after', data, user.name, now().getTime())
  }
  // A fix needs a photo after it, and someone else to close it.
  const move = (n, b, user) => tx(() => {
    const d = defect(n)
    if (b.action === 'fixed') {
      must(d.state === 'open', 'Already marked fixed', 409)
      run("UPDATE defects SET state='fixed', fix_note=? WHERE n=?", str(b.note, 'What was done', 500), d.n)
    } else if (b.action === 'close') {
      must(user.role === 'owner' && !user.viaKey, 'The site manager closes defects', 403)
      must(d.state === 'fixed', 'It has not been marked fixed', 409)
      run("UPDATE defects SET state='closed' WHERE n=?", d.n)
    } else if (b.action === 'reopen') {
      must(user.role === 'owner', 'The site manager reopens defects', 403)
      must(d.state !== 'open', 'It is already open', 409)
      must(inspection(d.inspection_id).stage !== 'signed off', 'The inspection is signed off', 409)
      run("UPDATE defects SET state='open' WHERE n=?", d.n)
    } else must(false, 'Unknown action')
    audit(user.name, `defect ${d.n}: ${b.action}`)
  })
  const signOff = (iid, user) => tx(() => {
    const i = inspection(iid)
    must(i.stage !== 'signed off', 'Already signed off', 409)
    must(!get('SELECT 1 FROM results WHERE inspection_id=? AND outcome IS NULL', i.id), 'Some checks are unanswered', 409)
    const open = get("SELECT COUNT(*) n FROM defects WHERE inspection_id=? AND state<>'closed'", i.id).n
    must(!open, `${open} defect(s) are still open`, 409)
    must(!get("SELECT 1 FROM results WHERE inspection_id=? AND outcome='fail'", i.id) || get('SELECT 1 FROM defects WHERE inspection_id=?', i.id), 'A failed check needs a defect raised for it', 409)
    run("UPDATE inspections SET stage='signed off', signed_by=?, signed_at=? WHERE id=?", user.name, now().getTime(), i.id)
    audit(user.name, `signed off ${i.name}, ${i.area}`)
    emit('inspection.signed_off', { area: i.area })
  })

  route('GET', '/api/inspections', 'staff', list)
  route('POST', '/api/inspections', 'staff', ({ body }) => schedule(body))
  route('GET', '/api/inspections/:id', 'staff', ({ params }) => { const i = inspection(params.id); return { ...i, results: results(i.id), defects: defects('WHERE d.inspection_id=?', i.id) } })
  route('POST', '/api/inspections/:id/answer', 'staff', ({ params, body }) => answer(params.id, body))
  route('POST', '/api/inspections/:id/defects', 'staff', ({ params, body }) => raise(params.id, body))
  route('POST', '/api/inspections/:id/signoff', 'owner', ({ params, user }) => { must(!user.viaKey, 'Sign-off is done by a person', 403); signOff(params.id, user) })
  route('GET', '/api/defects', 'staff', () => defects())
  route('GET', '/api/defects/:n', 'staff', ({ params }) => ({ ...defect(params.n), photos: all('SELECT stage, data, who, at FROM photos WHERE defect=? ORDER BY at', Number(params.n)) }))
  route('POST', '/api/defects/:n/photo', 'staff', ({ params, body, user }) => addPhoto(params.n, body, user))
  route('POST', '/api/defects/:n/move', 'staff', ({ params, body, user }) => move(params.n, body, user))
  route('GET', '/api/templates', 'staff', () => all('SELECT * FROM templates ORDER BY name').map((t) => ({ ...t, checks: JSON.parse(t.checks) })))
  route('POST', '/api/templates', 'owner', ({ body }) => { const checks = (Array.isArray(body.checks) ? body.checks : []).map((c) => str(c, 'Check', 200)); must(checks.length && checks.length <= 80, 'Add between one and 80 checks'); run('INSERT INTO templates VALUES(?,?,?)', id(), str(body.name, 'Name', 100), JSON.stringify(checks)) })
  // Diary entries are only added, never edited or removed.
  route('GET', '/api/diary', 'staff', () => all('SELECT * FROM diary ORDER BY date DESC, at DESC LIMIT 200'))
  route('POST', '/api/diary', 'staff', ({ body, user }) => { const date = day(body.date ?? today()); must(date <= today(), 'Not a future day'); run('INSERT INTO diary VALUES(?,?,?,?,?,?,?)', id(), date, str(body.weather, 'Weather', 60), int(body.workers, 'People on site', 0, 5000), str(body.note, 'What happened', 4000), user.name, now().getTime()) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'inspections', description: 'Inspections with open defect counts', inputSchema: object({}), run: () => list() },
    { name: 'open_defects', description: 'Defects not yet closed, with trade and due date', inputSchema: object({}), run: () => defects("WHERE d.state<>'closed'") },
    { name: 'site_diary', description: 'Recent diary entries', inputSchema: object({}), run: () => all('SELECT date, weather, workers, note, who FROM diary ORDER BY date DESC LIMIT 30') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Sitelog is running: http://localhost:${await build().listen()}`)
