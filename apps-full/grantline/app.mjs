// Grantline: grant applications for a charity. Deadlines, a section-by-section
// draft with word limits and reusable answers, then awards: spend and reports due.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS grants(id TEXT PRIMARY KEY, funder TEXT NOT NULL, title TEXT NOT NULL, ask INTEGER NOT NULL, deadline TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'researching', lead_id TEXT, award INTEGER NOT NULL DEFAULT 0, ends TEXT, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sections(id TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES grants(id) ON DELETE CASCADE, question TEXT NOT NULL, limit_words INTEGER NOT NULL, answer TEXT NOT NULL DEFAULT '', ready INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0, edited_by TEXT, position INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS answers(id TEXT PRIMARY KEY, label TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS budget(id TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES grants(id) ON DELETE CASCADE, name TEXT NOT NULL, amount INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS spend(id TEXT PRIMARY KEY, line_id TEXT NOT NULL REFERENCES budget(id), date TEXT NOT NULL, amount INTEGER NOT NULL, what TEXT NOT NULL, who TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES grants(id) ON DELETE CASCADE, title TEXT NOT NULL, due TEXT NOT NULL, sent TEXT);
`
const STAGES = ['researching', 'writing', 'submitted', 'awarded', 'declined']
export const words = (s) => (String(s).trim() ? String(s).trim().split(/\s+/).length : 0)

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'grantline', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3020), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { charity: 'Riverbank Trust', currency: 'USD' })
      if (process.env.SAMPLE !== 'off') run("INSERT OR IGNORE INTO answers VALUES('a1','Who we are','We are a neighbourhood charity running after-school and food programmes along the river since 2014.')")
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['charity', 'currency'], onRemove: (uid) => run('UPDATE grants SET lead_id=NULL WHERE lead_id=?', uid) })
  const today = () => isoDay(now())

  const grant = (gid) => { const g = get('SELECT g.*, u.name lead FROM grants g LEFT JOIN users u ON u.id=g.lead_id WHERE g.id=?', String(gid)); must(g, 'Grant not found', 404); return g }
  const sections = (gid) => all('SELECT id, question, limit_words limitWords, answer, ready, version, edited_by editedBy FROM sections WHERE grant_id=? ORDER BY position', gid).map((s) => ({ ...s, words: words(s.answer) }))
  const lines = (gid) => all('SELECT b.id, b.name, b.amount, COALESCE((SELECT SUM(amount) FROM spend s WHERE s.line_id=b.id),0) spent FROM budget b WHERE b.grant_id=? ORDER BY b.rowid', gid)
  const reports = (gid) => all('SELECT * FROM reports WHERE grant_id=? ORDER BY due', gid)
  const list = () => all('SELECT id FROM grants').map((x) => {
    const g = grant(x.id), s = sections(g.id)
    const open = ['researching', 'writing'].includes(g.stage)
    return { ...g, ready: s.filter((q) => q.ready).length, sections: s.length, days: Math.round((new Date(g.deadline) - new Date(today())) / 864e5), missed: open && g.deadline < today() }
  }).sort((a, b) => a.deadline.localeCompare(b.deadline))

  const save = (gid, b) => {
    const f = [str(b.funder, 'Funder', 120), str(b.title, 'Project', 160), int(b.ask, 'Amount asked', 1, 1e11), day(b.deadline), b.leadId || null, text(b.note, 2000)]
    if (gid) { grant(gid); run('UPDATE grants SET funder=?,title=?,ask=?,deadline=?,lead_id=?,note=? WHERE id=?', ...f, gid); return { id: gid } }
    const nid = id(); run('INSERT INTO grants(funder,title,ask,deadline,lead_id,note,id) VALUES(?,?,?,?,?,?,?)', ...f, nid); return { id: nid }
  }
  const move = (gid, body, user) => tx(() => {
    const g = grant(gid), to = body.stage
    must(STAGES.includes(to), 'Unknown stage')
    must(user.role === 'owner' || !['submitted', 'awarded', 'declined'].includes(to), 'Only the director can record that', 403)
    must(g.stage !== 'awarded' || to === 'awarded', 'An awarded grant stays awarded', 409)
    if (to === 'submitted') {
      const s = sections(g.id)
      must(s.length, 'Add the funder’s questions first', 409)
      const bad = s.filter((q) => !q.ready || q.words > q.limitWords || !q.words)
      must(!bad.length, `Not ready: ${bad.map((q) => q.question).join('; ')}`, 409)
      must(g.deadline >= today(), 'The deadline has passed', 409)
    }
    if (to === 'awarded') {
      must(g.stage === 'submitted', 'Only a submitted application can be awarded', 409)
      const award = int(body.award ?? g.ask, 'Award', 1, 1e11), ends = day(body.ends)
      must(ends > today(), 'The end date must be ahead')
      run('UPDATE grants SET award=?, ends=? WHERE id=?', award, ends, g.id)
      for (const [title, due] of [['Interim report', addDays(today(), Math.round((new Date(ends) - new Date(today())) / 864e5 / 2))], ['Final report', addDays(ends, 30)]]) run('INSERT INTO reports(id,grant_id,title,due) VALUES(?,?,?,?)', id(), g.id, title, due)
    }
    run('UPDATE grants SET stage=? WHERE id=?', to, g.id)
    audit(user.name, `${g.funder}: ${to}`)
    emit('grant.' + to, { funder: g.funder, title: g.title })
  })
  // Two people writing at once cannot silently overwrite each other.
  function write(sid, body, user) {
    const s = get('SELECT s.*, g.stage FROM sections s JOIN grants g ON g.id=s.grant_id WHERE s.id=?', sid)
    must(s, 'Question not found', 404)
    must(['researching', 'writing'].includes(s.stage), 'This application has been sent', 409)
    must(body.version === s.version, `${s.edited_by ?? 'Someone'} changed this while you were writing. Reload and try again.`, 409)
    const answer = text(body.answer, 20000), ready = body.ready ? 1 : 0
    must(!ready || (words(answer) > 0 && words(answer) <= s.limit_words), `Keep it to ${s.limit_words} words before marking it ready`)
    run('UPDATE sections SET answer=?, ready=?, version=version+1, edited_by=? WHERE id=?', answer, ready, user.name, sid)
    run("UPDATE grants SET stage='writing' WHERE id=? AND stage='researching'", s.grant_id)
    return { version: s.version + 1, words: words(answer) }
  }
  const full = (gid) => { const g = grant(gid); const b = lines(g.id); return { ...g, sections: sections(g.id), budget: b, spent: b.reduce((n, l) => n + l.spent, 0), spend: all('SELECT s.*, b.name line FROM spend s JOIN budget b ON b.id=s.line_id WHERE b.grant_id=? ORDER BY s.date DESC', g.id), reports: reports(g.id) } }
  const report = () => {
    const rows = list()
    const decided = rows.filter((g) => ['awarded', 'declined'].includes(g.stage))
    return { inPlay: rows.filter((g) => g.stage === 'submitted').reduce((n, g) => n + g.ask, 0), awarded: rows.reduce((n, g) => n + g.award, 0), success: decided.length ? Math.round(decided.filter((g) => g.stage === 'awarded').length / decided.length * 100) : null,
      due: all('SELECT r.title, r.due, g.funder, g.id grantId FROM reports r JOIN grants g ON g.id=r.grant_id WHERE r.sent IS NULL ORDER BY r.due').map((r) => ({ ...r, late: r.due < today() })) }
  }

  route('GET', '/api/grants', 'staff', list)
  route('POST', '/api/grants', 'staff', ({ body }) => save(null, body))
  route('GET', '/api/grants/:id', 'staff', ({ params }) => full(params.id))
  route('PATCH', '/api/grants/:id', 'staff', ({ params, body }) => save(params.id, body))
  route('POST', '/api/grants/:id/stage', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/grants/:id/sections', 'staff', ({ params, body }) => { const g = grant(params.id); must(['researching', 'writing'].includes(g.stage), 'This application has been sent', 409); run('INSERT INTO sections(id,grant_id,question,limit_words,position) VALUES(?,?,?,?,?)', id(), g.id, str(body.question, 'Question', 500), int(body.limitWords, 'Word limit', 10, 5000), sections(g.id).length) })
  route('PATCH', '/api/sections/:id', 'staff', ({ params, body, user }) => write(params.id, body, user))
  route('POST', '/api/grants/:id/budget', 'owner', ({ params, body }) => { const g = grant(params.id); run('INSERT INTO budget VALUES(?,?,?,?)', id(), g.id, str(body.name, 'Line', 120), int(body.amount, 'Amount', 1, 1e11)) })
  route('POST', '/api/spend', 'staff', ({ body, user }) => tx(() => {
    const l = get('SELECT b.*, g.stage, g.ends FROM budget b JOIN grants g ON g.id=b.grant_id WHERE b.id=?', String(body.lineId))
    must(l && l.stage === 'awarded', 'Spend is recorded against awarded grants', 409)
    const amount = int(body.amount, 'Amount', 1, 1e11), date = day(body.date)
    must(date <= l.ends && date <= today(), 'The date is outside the grant')
    // Funders do not pay for overspending a line.
    const left = l.amount - get('SELECT COALESCE(SUM(amount),0) n FROM spend WHERE line_id=?', l.id).n
    must(amount <= left, `Only ${(left / 100).toFixed(2)} is left on ${l.name}`, 409)
    run('INSERT INTO spend VALUES(?,?,?,?,?,?)', id(), l.id, date, amount, str(body.what, 'What it was for', 300), user.name)
  }))
  route('POST', '/api/reports/:id/sent', 'owner', ({ params, user }) => { must(run('UPDATE reports SET sent=? WHERE id=? AND sent IS NULL', today(), params.id).changes, 'Report not found', 404); audit(user.name, 'report sent') })
  route('GET', '/api/answers', 'staff', () => all('SELECT * FROM answers ORDER BY label'))
  route('POST', '/api/answers', 'staff', ({ body }) => { run('INSERT INTO answers VALUES(?,?,?)', id(), str(body.label, 'Label', 100), str(body.body, 'Answer', 20000)) })
  route('GET', '/api/report', 'staff', report)

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'grants', description: 'Applications by deadline with readiness', inputSchema: object({}), run: () => list() },
    { name: 'read_application', description: 'Questions, drafts, budget and spend for one grant', inputSchema: object({ id: s }, ['id']), run: (a) => full(a.id) },
    { name: 'reusable_answers', description: 'Standard answers to draft from', inputSchema: object({}), run: () => all('SELECT label, body FROM answers') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Grantline is running: http://localhost:${await build().listen()}`)
