// Cohortly: cohort courses. Lessons unlock by day from each cohort's start,
// students use a private link, work is reviewed, and finishing earns a certificate.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL, day INTEGER NOT NULL, task TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS cohorts(id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), name TEXT NOT NULL, start TEXT NOT NULL, seats INTEGER NOT NULL, code TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, cohort_id TEXT NOT NULL REFERENCES cohorts(id), name TEXT NOT NULL, email TEXT NOT NULL, joined INTEGER NOT NULL, UNIQUE(cohort_id, email));
CREATE TABLE IF NOT EXISTS progress(student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE, lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE, work TEXT NOT NULL DEFAULT '', feedback TEXT NOT NULL DEFAULT '', state TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(student_id, lesson_id));
CREATE TABLE IF NOT EXISTS certificates(code TEXT PRIMARY KEY, student_id TEXT UNIQUE NOT NULL REFERENCES students(id), issued TEXT NOT NULL);
`

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'cohortly', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3019), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { school: 'Fieldnote School' })
      if (process.env.SAMPLE === 'off') return
      run("INSERT OR IGNORE INTO courses VALUES('c1','Writing that gets read','Three weeks to clearer work writing.')")
      for (const [i, title, d, body, task] of [[1, 'Start with the reader', 0, 'Before a word, name who reads this and what they will do next.', 'Describe your reader in two sentences.'], [2, 'Lead with the answer', 3, 'Put the conclusion first. Background can wait.', 'Rewrite one email so the first line is the answer.'], [3, 'Cut a third', 7, 'Delete what the reader would not miss.', '']]) run('INSERT OR IGNORE INTO lessons VALUES(?,?,?,?,?,?)', 'l' + i, 'c1', title, body, d, task)
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['school'] })
  const today = () => isoDay(now())

  const lessons = (cid) => all('SELECT * FROM lessons WHERE course_id=? ORDER BY day, title', cid)
  const cohort = (coid) => { const c = get('SELECT c.*, k.title course FROM cohorts c JOIN courses k ON k.id=c.course_id WHERE c.id=?', String(coid)); must(c, 'Cohort not found', 404); return c }
  // A lesson opens so many days after the cohort starts.
  const opens = (c, l) => addDays(c.start, l.day)
  const done = (sid) => get("SELECT COUNT(*) n FROM progress WHERE student_id=? AND state='done'", sid).n
  function certificate(s) {
    const c = cohort(s.cohort_id), total = lessons(c.course_id).length
    let cert = get('SELECT * FROM certificates WHERE student_id=?', s.id)
    if (!cert && total && done(s.id) === total) {
      cert = { code: id().slice(0, 12), student_id: s.id, issued: today() }
      run('INSERT INTO certificates VALUES(?,?,?)', cert.code, s.id, cert.issued)
      emit('course.completed', { student: s.name, course: c.course })
    }
    return cert ?? null
  }
  const roster = (coid) => {
    const c = cohort(coid), list = lessons(c.course_id)
    const open = list.filter((l) => opens(c, l) <= today()).length
    return all('SELECT * FROM students WHERE cohort_id=? ORDER BY name', c.id).map((s) => ({ id: s.id, name: s.name, email: s.email, token: s.token, done: done(s.id), total: list.length, behind: Math.max(0, open - get('SELECT COUNT(*) n FROM progress WHERE student_id=?', s.id).n), certificate: get('SELECT code FROM certificates WHERE student_id=?', s.id)?.code ?? null }))
  }
  const cohorts = () => all('SELECT c.*, k.title course, (SELECT COUNT(*) FROM students s WHERE s.cohort_id=c.id) students FROM cohorts c JOIN courses k ON k.id=c.course_id ORDER BY c.start DESC')
  const waiting = () => all("SELECT p.student_id studentId, p.lesson_id lessonId, p.work, p.at, s.name student, l.title lesson, l.task FROM progress p JOIN students s ON s.id=p.student_id JOIN lessons l ON l.id=p.lesson_id WHERE p.state='submitted' ORDER BY p.at")

  route('GET', '/api/courses', 'staff', () => all('SELECT * FROM courses ORDER BY title').map((c) => ({ ...c, lessons: lessons(c.id) })))
  route('POST', '/api/courses', 'owner', ({ body }) => { const cid = id(); run('INSERT INTO courses VALUES(?,?,?)', cid, str(body.title, 'Title', 160), text(body.summary, 500)); return { id: cid } })
  const lesson = (b) => [str(b.title, 'Title', 160), str(b.body, 'Lesson text', 20000), int(b.day, 'Day', 0, 365), text(b.task, 2000)]
  route('POST', '/api/courses/:id/lessons', 'owner', ({ params, body }) => { must(get('SELECT 1 FROM courses WHERE id=?', params.id), 'Course not found', 404); run('INSERT INTO lessons(title,body,day,task,id,course_id) VALUES(?,?,?,?,?,?)', ...lesson(body), id(), params.id) })
  route('PATCH', '/api/lessons/:id', 'owner', ({ params, body }) => { must(run('UPDATE lessons SET title=?,body=?,day=?,task=? WHERE id=?', ...lesson(body), params.id).changes, 'Lesson not found', 404) })
  route('GET', '/api/cohorts', 'staff', cohorts)
  route('POST', '/api/cohorts', 'owner', ({ body }) => { must(get('SELECT 1 FROM courses WHERE id=?', String(body.courseId)), 'Choose a course'); const cid = id(); run('INSERT INTO cohorts VALUES(?,?,?,?,?,?)', cid, body.courseId, str(body.name, 'Name', 80), day(body.start), int(body.seats, 'Seats', 1, 5000), id().slice(0, 10)); return { id: cid } })
  route('GET', '/api/cohorts/:id', 'staff', ({ params }) => ({ ...cohort(params.id), roster: roster(params.id) }))
  route('GET', '/api/review', 'staff', waiting)
  route('POST', '/api/review', 'staff', ({ body, user }) => tx(() => {
    const p = get("SELECT * FROM progress WHERE student_id=? AND lesson_id=? AND state='submitted'", String(body.studentId), String(body.lessonId))
    must(p, 'Nothing to review', 404)
    const s = get('SELECT * FROM students WHERE id=?', p.student_id)
    const passed = body.passed === true || body.passed === 'true'
    const feedback = passed ? text(body.feedback, 4000) : str(body.feedback, 'Say what to change', 4000)
    run('UPDATE progress SET state=?, feedback=? WHERE student_id=? AND lesson_id=?', passed ? 'done' : 'again', feedback, p.student_id, p.lesson_id)
    notify(s.email, passed ? 'Your work passed' : 'Your work needs another go', `${feedback}\n\n/?learn=${s.token}`)
    audit(user.name, `reviewed ${s.name}`)
    certificate(s)
  }))

  const byCode = (code) => { const c = get('SELECT c.*, k.title course, k.summary FROM cohorts c JOIN courses k ON k.id=c.course_id WHERE c.code=?', code); must(c, 'That sign-up link does not work', 404); return c }
  const taken = (cid) => get('SELECT COUNT(*) n FROM students WHERE cohort_id=?', cid).n
  route('GET', '/api/public/join/:code', 'anyone', ({ params }) => { const c = byCode(params.code); return { school: setting('school'), course: c.course, summary: c.summary, cohort: c.name, start: c.start, left: Math.max(0, c.seats - taken(c.id)) } })
  route('POST', '/api/public/join/:code', 'anyone', ({ params, body, req }) => tx(() => {
    limit('join:' + req.socket.remoteAddress, 10)
    const c = byCode(params.code)
    const name = str(body.name, 'Name', 120), to = email(body.email)
    must(taken(c.id) < c.seats, 'This cohort is full', 409)
    const token = id() + id()
    // The link goes to the address, so nobody can take someone else's place by typing it.
    if (!get('SELECT 1 FROM students WHERE cohort_id=? AND email=?', c.id, to)) {
      run('INSERT INTO students VALUES(?,?,?,?,?,?)', id(), token, c.id, name, to, now().getTime())
      notify(to, `Your place on ${c.course}`, `Your private link: /?learn=${token}`)
    }
    return { ok: true }
  }))

  const byToken = (t) => { const s = get('SELECT * FROM students WHERE token=?', t); must(s, 'That link does not work', 404); return s }
  const classroom = (s) => {
    const c = cohort(s.cohort_id)
    const mine = new Map(all('SELECT * FROM progress WHERE student_id=?', s.id).map((p) => [p.lesson_id, p]))
    const list = lessons(c.course_id).map((l) => {
      const open = opens(c, l) <= today(), p = mine.get(l.id)
      // A locked lesson gives away only its title and date.
      return open ? { id: l.id, title: l.title, body: l.body, task: l.task, opens: opens(c, l), open, state: p?.state ?? 'new', work: p?.work ?? '', feedback: p?.feedback ?? '' } : { id: l.id, title: l.title, opens: opens(c, l), open }
    })
    return { school: setting('school'), name: s.name, course: c.course, cohort: c.name, lessons: list, done: done(s.id), certificate: certificate(s)?.code ?? null }
  }
  route('GET', '/api/public/learn/:token', 'anyone', ({ params }) => classroom(byToken(params.token)))
  route('POST', '/api/public/learn/:token/:lesson', 'anyone', ({ params, body, req }) => tx(() => {
    limit('work:' + req.socket.remoteAddress, 60)
    const s = byToken(params.token), c = cohort(s.cohort_id)
    const l = get('SELECT * FROM lessons WHERE id=? AND course_id=?', params.lesson, c.course_id)
    must(l && opens(c, l) <= today(), 'That lesson is not open yet', 409)
    must(get('SELECT state FROM progress WHERE student_id=? AND lesson_id=?', s.id, l.id)?.state !== 'done', 'Already complete', 409)
    const work = l.task ? str(body.work, 'Your work', 10000) : ''
    run('INSERT INTO progress(student_id,lesson_id,work,state,at) VALUES(?,?,?,?,?) ON CONFLICT(student_id,lesson_id) DO UPDATE SET work=excluded.work, state=excluded.state, at=excluded.at', s.id, l.id, work, l.task ? 'submitted' : 'done', now().getTime())
    if (l.task) emit('work.submitted', { student: s.name, lesson: l.title })
    return classroom(s)
  }))
  route('GET', '/api/public/certificate/:code', 'anyone', ({ params }) => { const c = get('SELECT c.issued, s.name, s.cohort_id FROM certificates c JOIN students s ON s.id=c.student_id WHERE c.code=?', params.code); must(c, 'No certificate has that code', 404); return { school: setting('school'), name: c.name, course: cohort(c.cohort_id).course, issued: c.issued, code: params.code } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'cohorts', description: 'Cohorts with student counts', inputSchema: object({}), run: () => cohorts().map(({ code, ...c }) => c) },
    { name: 'progress', description: 'Who is behind in a cohort', inputSchema: object({ cohortId: s }, ['cohortId']), run: (a) => roster(a.cohortId).map(({ token, ...r }) => r) },
    { name: 'work_to_review', description: 'Submitted work waiting for feedback', inputSchema: object({}), run: () => waiting() },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Cohortly is running: http://localhost:${await build().listen()}`)
