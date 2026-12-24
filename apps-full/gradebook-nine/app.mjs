// Gradebook Nine: classes, weighted categories, marks that stay private until
// returned, attendance, and a report page each family opens with their own link.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, name TEXT NOT NULL, teacher_id TEXT);
CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS enrolled(class_id TEXT NOT NULL REFERENCES classes(id), student_id TEXT NOT NULL REFERENCES students(id), PRIMARY KEY(class_id, student_id));
CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY, class_id TEXT NOT NULL REFERENCES classes(id), name TEXT NOT NULL, weight INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS work(id TEXT PRIMARY KEY, class_id TEXT NOT NULL REFERENCES classes(id), category_id TEXT NOT NULL REFERENCES categories(id), title TEXT NOT NULL, due TEXT NOT NULL, points INTEGER NOT NULL, returned INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS marks(work_id TEXT NOT NULL REFERENCES work(id) ON DELETE CASCADE, student_id TEXT NOT NULL REFERENCES students(id), score REAL, flag TEXT NOT NULL DEFAULT '', comment TEXT NOT NULL DEFAULT '', PRIMARY KEY(work_id, student_id));
CREATE TABLE IF NOT EXISTS attendance(class_id TEXT NOT NULL, student_id TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(class_id, student_id, date));
`
export const letter = (p) => (p == null ? '—' : p >= 90 ? 'A' : p >= 80 ? 'B' : p >= 70 ? 'C' : p >= 60 ? 'D' : 'F')

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'gradebook-nine', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3010), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { school: 'Northgate Learning' })
      if (process.env.SAMPLE === 'off') return
      run("INSERT OR IGNORE INTO classes(id,name) VALUES('k1','Year 9 Science')")
      for (const [cid, name, weight] of [['c1', 'Homework', 20], ['c2', 'Projects', 30], ['c3', 'Tests', 50]]) run('INSERT OR IGNORE INTO categories VALUES(?,?,?,?)', cid, 'k1', name, weight)
      for (const [i, name] of ['Ada Brooks', 'Ben Carter', 'Chloe Diaz', 'Dev Patel', 'Ella Nguyen', 'Finn Walsh'].entries()) {
        run('INSERT OR IGNORE INTO students(id,token,name) VALUES(?,?,?)', 's' + i, id() + id(), name)
        run("INSERT OR IGNORE INTO enrolled VALUES('k1',?)", 's' + i)
      }
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting, notify } = common(app, { editable: ['school'], onRemove: (uid) => run('UPDATE classes SET teacher_id=NULL WHERE teacher_id=?', uid) })

  // A teacher reaches only their own classes; the owner reaches all of them.
  const klass = (cid, user) => { const c = get('SELECT * FROM classes WHERE id=?', String(cid)); must(c && (user.role === 'owner' || c.teacher_id === user.id), 'Class not found', 404); return c }
  const item = (wid, user) => { const w = get('SELECT * FROM work WHERE id=?', String(wid)); must(w, 'Assignment not found', 404); klass(w.class_id, user); return w }

  // Each category is averaged by points, then weighted. Categories with nothing
  // marked are left out so an early term is not dragged down. Missing counts as
  // nothing; excused does not count at all.
  function grade(classId, studentId, onlyReturned) {
    const parts = all('SELECT * FROM categories WHERE class_id=?', classId).map((c) => {
      const rows = all(`SELECT w.points, m.score, m.flag FROM work w JOIN marks m ON m.work_id=w.id AND m.student_id=? WHERE w.category_id=? ${onlyReturned ? 'AND w.returned=1' : ''}`, studentId, c.id).filter((r) => r.flag !== 'excused' && (r.score != null || r.flag === 'missing'))
      const out = rows.reduce((n, r) => n + r.points, 0)
      return { name: c.name, weight: c.weight, percent: out ? rows.reduce((n, r) => n + (r.flag === 'missing' ? 0 : r.score), 0) / out * 100 : null }
    })
    const used = parts.filter((p) => p.percent != null)
    const weight = used.reduce((n, p) => n + p.weight, 0)
    const percent = weight ? Math.round(used.reduce((n, p) => n + p.percent * p.weight, 0) / weight * 10) / 10 : null
    return { percent, letter: letter(percent), parts }
  }

  function book(cid, user) {
    const c = klass(cid, user)
    const students = all('SELECT s.id, s.name, s.email, s.token FROM enrolled e JOIN students s ON s.id=e.student_id WHERE e.class_id=? ORDER BY s.name', c.id)
    const work = all('SELECT w.id, w.title, w.due, w.points, w.returned, w.category_id categoryId, k.name category FROM work w JOIN categories k ON k.id=w.category_id WHERE w.class_id=? ORDER BY w.due, w.title', c.id)
    const marks = all('SELECT m.work_id workId, m.student_id studentId, m.score, m.flag, m.comment FROM marks m JOIN work w ON w.id=m.work_id WHERE w.class_id=?', c.id)
    return { id: c.id, name: c.name, teacherId: c.teacher_id, categories: all('SELECT id, name, weight FROM categories WHERE class_id=?', c.id), work, marks,
      students: students.map((s) => ({ ...s, ...grade(c.id, s.id), absences: get("SELECT COUNT(*) n FROM attendance WHERE class_id=? AND student_id=? AND state='absent'", c.id, s.id).n })) }
  }

  function mark(wid, body, user) {
    const w = item(wid, user)
    must(get('SELECT 1 FROM enrolled WHERE class_id=? AND student_id=?', w.class_id, String(body.studentId)), 'That student is not in this class', 404)
    const flag = ['', 'missing', 'excused', 'late'].includes(body.flag ?? '') ? body.flag ?? '' : ''
    const score = body.score === '' || body.score == null ? null : Number(body.score)
    must(score === null || (score >= 0 && score <= w.points * 1.2), `The mark must be from 0 to ${w.points} (up to 20% extra credit)`)
    run('INSERT INTO marks VALUES(?,?,?,?,?) ON CONFLICT(work_id,student_id) DO UPDATE SET score=excluded.score, flag=excluded.flag, comment=excluded.comment', w.id, String(body.studentId), score, flag, text(body.comment, 500))
  }

  const giveBack = (wid, user) => tx(() => {
    const w = item(wid, user)
    must(!w.returned, 'Already returned', 409)
    run('UPDATE work SET returned=1 WHERE id=?', w.id)
    for (const s of all('SELECT s.name, s.email, s.token FROM marks m JOIN students s ON s.id=m.student_id WHERE m.work_id=?', w.id)) if (s.email) notify(s.email, `Marks returned: ${w.title}`, `${s.name}: see /?report=${s.token}`)
    audit(user.name, `returned ${w.title}`)
    emit('work.returned', { id: w.id, title: w.title })
  })

  route('GET', '/api/classes', 'staff', ({ user }) => all(`SELECT c.id, c.name, c.teacher_id teacherId, u.name teacher, (SELECT COUNT(*) FROM enrolled e WHERE e.class_id=c.id) students FROM classes c LEFT JOIN users u ON u.id=c.teacher_id ${user.role === 'owner' ? '' : 'WHERE c.teacher_id=?'} ORDER BY c.name`, ...(user.role === 'owner' ? [] : [user.id])))
  route('POST', '/api/classes', 'owner', ({ body }) => tx(() => {
    const cid = id()
    run('INSERT INTO classes VALUES(?,?,?)', cid, str(body.name, 'Class name', 80), body.teacherId || null)
    for (const [name, weight] of [['Homework', 20], ['Projects', 30], ['Tests', 50]]) run('INSERT INTO categories VALUES(?,?,?,?)', id(), cid, name, weight)
    return { id: cid }
  }))
  route('PATCH', '/api/classes/:id', 'owner', ({ params, body, user }) => { klass(params.id, user); run('UPDATE classes SET name=?, teacher_id=? WHERE id=?', str(body.name, 'Class name', 80), body.teacherId || null, params.id) })
  route('GET', '/api/classes/:id', 'staff', ({ params, user }) => book(params.id, user))
  route('PATCH', '/api/classes/:id/weights', 'staff', ({ params, body, user }) => tx(() => {
    klass(params.id, user)
    const cats = all('SELECT id FROM categories WHERE class_id=?', params.id)
    const weights = cats.map((c) => int(body.weights?.[c.id], 'Each weight', 0, 100))
    must(weights.reduce((a, b) => a + b, 0) === 100, 'The weights must add up to 100')
    cats.forEach((c, i) => run('UPDATE categories SET weight=? WHERE id=?', weights[i], c.id))
  }))
  route('POST', '/api/classes/:id/students', 'staff', ({ params, body, user }) => tx(() => {
    klass(params.id, user)
    const sid = id()
    run('INSERT INTO students VALUES(?,?,?,?)', sid, id() + id(), str(body.name, 'Name', 100), body.email ? email(body.email) : '')
    run('INSERT INTO enrolled VALUES(?,?)', params.id, sid)
    return { id: sid }
  }))
  route('POST', '/api/classes/:id/work', 'staff', ({ params, body, user }) => {
    klass(params.id, user)
    must(get('SELECT 1 FROM categories WHERE id=? AND class_id=?', String(body.categoryId), params.id), 'Choose a category')
    const wid = id()
    run('INSERT INTO work(id,class_id,category_id,title,due,points) VALUES(?,?,?,?,?,?)', wid, params.id, body.categoryId, str(body.title, 'Title', 120), day(body.due), int(body.points, 'Points', 1, 1000))
    return { id: wid }
  })
  route('DELETE', '/api/work/:id', 'staff', ({ params, user }) => { const w = item(params.id, user); must(!w.returned, 'Returned work cannot be deleted', 409); run('DELETE FROM work WHERE id=?', w.id) })
  route('PATCH', '/api/work/:id/marks', 'staff', ({ params, body, user }) => mark(params.id, body, user))
  route('POST', '/api/work/:id/return', 'staff', ({ params, user }) => giveBack(params.id, user))
  route('GET', '/api/classes/:id/attendance', 'staff', ({ params, user, query }) => { klass(params.id, user); return all('SELECT student_id studentId, state FROM attendance WHERE class_id=? AND date=?', params.id, day(query.date)) })
  route('POST', '/api/classes/:id/attendance', 'staff', ({ params, body, user }) => tx(() => {
    klass(params.id, user)
    const date = day(body.date)
    must(date <= isoDay(now()), 'You cannot mark a day that has not happened')
    for (const [sid, state] of Object.entries(body.marks ?? {})) {
      must(['present', 'late', 'absent'].includes(state) && get('SELECT 1 FROM enrolled WHERE class_id=? AND student_id=?', params.id, sid), 'Unknown student or state')
      run('INSERT INTO attendance VALUES(?,?,?,?) ON CONFLICT(class_id,student_id,date) DO UPDATE SET state=excluded.state', params.id, sid, date, state)
    }
  }))

  // What a family sees: returned work only, and nobody else's name.
  route('GET', '/api/public/report/:token', 'anyone', ({ params }) => {
    const s = get('SELECT * FROM students WHERE token=?', params.token)
    must(s, 'That link does not match a report', 404)
    return { school: setting('school'), name: s.name, classes: all('SELECT c.id, c.name FROM enrolled e JOIN classes c ON c.id=e.class_id WHERE e.student_id=?', s.id).map((c) => {
      const g = grade(c.id, s.id, true)
      return { name: c.name, percent: g.percent, letter: g.letter, absences: get("SELECT COUNT(*) n FROM attendance WHERE class_id=? AND student_id=? AND state='absent'", c.id, s.id).n,
        work: all('SELECT w.title, w.due, w.points, m.score, m.flag, m.comment FROM work w JOIN marks m ON m.work_id=w.id AND m.student_id=? WHERE w.class_id=? AND w.returned=1 ORDER BY w.due DESC', s.id, c.id) }
    }) }
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'list_classes', description: 'Classes and their ids', inputSchema: object({}), run: () => all('SELECT id, name FROM classes') },
    { name: 'class_grades', description: 'Every student in a class with their weighted grade', inputSchema: object({ classId: s }, ['classId']), run: (a, _, user) => book(a.classId, user).students.map(({ token, ...x }) => x) },
    { name: 'set_mark', description: 'Enter a mark or flag (missing, excused, late); it stays private until the work is returned', inputSchema: object({ workId: s, studentId: s, score: { type: 'number' }, flag: s, comment: s }, ['workId', 'studentId']), run: (a, _, user) => { mark(a.workId, a, user); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Gradebook Nine is running: http://localhost:${await build().listen()}`)
