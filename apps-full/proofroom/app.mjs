// Proofroom: a small press or journal. Submissions, blind reading with scores,
// decisions, a production schedule worked back from publication, and versions.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS manuscripts(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, title TEXT NOT NULL, author TEXT NOT NULL, email TEXT NOT NULL, words INTEGER NOT NULL, synopsis TEXT NOT NULL, link TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'submitted', publish TEXT, sent TEXT NOT NULL, decided TEXT, letter TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS reads(manuscript_id TEXT NOT NULL REFERENCES manuscripts(id), reader_id TEXT NOT NULL, score INTEGER NOT NULL, report TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(manuscript_id, reader_id));
CREATE TABLE IF NOT EXISTS steps(manuscript_id TEXT NOT NULL REFERENCES manuscripts(id), position INTEGER NOT NULL, name TEXT NOT NULL, due TEXT NOT NULL, done TEXT, PRIMARY KEY(manuscript_id, position));
CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, manuscript_id TEXT NOT NULL REFERENCES manuscripts(id), n INTEGER NOT NULL, link TEXT NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
`
// Production steps and how many days before publication each must be finished.
const PLAN = [['Structural edit', 150], ['Copy edit', 105], ['Cover', 90], ['First proofs', 70], ['Author corrections', 56], ['Final proofs', 42], ['To printer', 35]]
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'proofroom', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3035), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { press: 'Saltmarsh Editions', open: 'yes', reply: '12' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['press', 'open', 'reply'] })
  const today = () => isoDay(now())

  const ms = (mid) => { const m = get('SELECT * FROM manuscripts WHERE id=?', String(mid)); must(m, 'Manuscript not found', 404); return m }
  const link = (v) => { const l = str(v, 'Link to the file', 500); must(/^https?:\/\//.test(l), 'The link must start with http:// or https://'); return l }
  const addVersion = (mid, url, note, who) => run('INSERT INTO versions VALUES(?,?,?,?,?,?,?)', id(), mid, get('SELECT COUNT(*) n FROM versions WHERE manuscript_id=?', mid).n + 1, url, note, who, now().getTime())
  function submit(b) {
    return tx(() => {
      must(setting('open') === 'yes', 'Submissions are closed just now', 409)
      const to = email(b.email)
      must(!get("SELECT 1 FROM manuscripts WHERE email=? AND stage='submitted'", to), 'We already have something of yours to read', 409)
      const mid = id(), token = id() + id(), url = link(b.link)
      run('INSERT INTO manuscripts(id,token,title,author,email,words,synopsis,link,sent) VALUES(?,?,?,?,?,?,?,?,?)', mid, token, str(b.title, 'Title', 200), str(b.author, 'Author', 120), to, int(b.words, 'Word count', 1, 2e6), str(b.synopsis, 'Synopsis', 3000), url, today())
      addVersion(mid, url, 'As submitted', 'author')
      notify(to, `${setting('press')} has your manuscript`, `We reply within ${setting('reply')} weeks. Follow it at /?ms=${token}`)
      emit('manuscript.submitted', { title: b.title })
      return token
    })
  }
  // Readers are not told who wrote it, and see others' scores only after their own.
  function view(m, user) {
    const mine = get('SELECT score, report FROM reads WHERE manuscript_id=? AND reader_id=?', m.id, user.id)
    const owner = user.role === 'owner'
    const reads = owner || mine ? all('SELECT r.score, r.report, u.name FROM reads r LEFT JOIN users u ON u.id=r.reader_id WHERE manuscript_id=? ORDER BY r.at', m.id) : []
    const blind = !owner && m.stage === 'submitted'
    const { token, email: e, ...rest } = m
    return { ...rest, ...(owner ? { email: e, token } : {}), author: blind ? 'Withheld until a decision' : m.author, mine: mine ?? null, reads,
      average: reads.length ? Math.round(reads.reduce((s, r) => s + r.score, 0) / reads.length * 10) / 10 : null,
      steps: all('SELECT position, name, due, done FROM steps WHERE manuscript_id=? ORDER BY position', m.id).map((s) => ({ ...s, late: !s.done && s.due < today() })),
      versions: all('SELECT n, link, note, who, at FROM versions WHERE manuscript_id=? ORDER BY n', m.id).map((v) => blind ? { ...v, who: '' } : v),
      waiting: m.stage === 'submitted' && addDays(m.sent, Number(setting('reply')) * 7) < today() }
  }
  const list = (user) => all('SELECT * FROM manuscripts ORDER BY sent, rowid').map((m) => { const v = view(m, user); return { id: v.id, title: v.title, author: v.author, words: v.words, stage: v.stage, sent: v.sent, publish: v.publish, average: v.average, reads: get('SELECT COUNT(*) n FROM reads WHERE manuscript_id=?', m.id).n, read: !!v.mine, waiting: v.waiting, next: v.steps.find((s) => !s.done) ?? null } })

  const score = (mid, b, user) => tx(() => {
    const m = ms(mid)
    must(m.stage === 'submitted', 'A decision has been made', 409)
    run('INSERT INTO reads VALUES(?,?,?,?,?) ON CONFLICT(manuscript_id,reader_id) DO UPDATE SET score=excluded.score, report=excluded.report', m.id, user.id, int(b.score, 'Score', 1, 5), str(b.report, 'Your report', 4000), now().getTime())
  })
  const decide = (mid, b, user) => tx(() => {
    const m = ms(mid)
    must(m.stage === 'submitted', 'Already decided', 409)
    const letter = str(b.letter, 'Letter to the author', 4000)
    if (b.accept) {
      must(get('SELECT 1 FROM reads WHERE manuscript_id=?', m.id), 'Somebody needs to read it first', 409)
      const publish = day(b.publish)
      must(publish >= addDays(today(), PLAN[0][1]), `Allow at least ${PLAN[0][1]} days to publication`)
      run("UPDATE manuscripts SET stage='editing', publish=?, decided=?, letter=? WHERE id=?", publish, today(), letter, m.id)
      PLAN.forEach(([name, before], i) => run('INSERT INTO steps VALUES(?,?,?,?,NULL)', m.id, i, name, addDays(publish, -before)))
    } else run("UPDATE manuscripts SET stage='declined', decided=?, letter=? WHERE id=?", today(), letter, m.id)
    notify(m.email, `About ${m.title}`, letter)
    audit(user.name, `${b.accept ? 'accepted' : 'declined'} ${m.title}`)
    emit(b.accept ? 'manuscript.accepted' : 'manuscript.declined', { title: m.title })
  })
  // Steps are finished in order; the stage follows them.
  const finish = (mid, position, user) => tx(() => {
    const m = ms(mid)
    const next = get('SELECT * FROM steps WHERE manuscript_id=? AND done IS NULL ORDER BY position LIMIT 1', m.id)
    must(next && next.position === int(position, 'Step', 0, 20), 'Finish the earlier steps first', 409)
    run('UPDATE steps SET done=? WHERE manuscript_id=? AND position=?', today(), m.id, next.position)
    const stage = next.position >= 6 ? 'at print' : next.position >= 2 ? 'proofing' : 'editing'
    run('UPDATE manuscripts SET stage=? WHERE id=?', stage, m.id)
    audit(user.name, `${m.title}: ${next.name} done`)
  })
  // Moving publication moves everything not yet done.
  const reschedule = (mid, date, user) => tx(() => {
    const m = ms(mid)
    must(m.publish && m.stage !== 'at print', 'This book has no open schedule', 409)
    const publish = day(date)
    must(publish > today(), 'Choose a future date')
    run('UPDATE manuscripts SET publish=? WHERE id=?', publish, m.id)
    for (const [i, [, before]] of PLAN.entries()) run('UPDATE steps SET due=? WHERE manuscript_id=? AND position=? AND done IS NULL', addDays(publish, -before), m.id, i)
    audit(user.name, `moved ${m.title} to ${publish}`)
  })

  route('GET', '/api/manuscripts', 'staff', ({ user }) => list(user))
  route('GET', '/api/manuscripts/:id', 'staff', ({ params, user }) => view(ms(params.id), user))
  route('POST', '/api/manuscripts/:id/read', 'staff', ({ params, body, user }) => score(params.id, body, user))
  route('POST', '/api/manuscripts/:id/decide', 'owner', ({ params, body, user }) => { must(!user.viaKey, 'Decisions are made by a person', 403); decide(params.id, body, user) })
  route('POST', '/api/manuscripts/:id/step', 'staff', ({ params, body, user }) => finish(params.id, body.position, user))
  route('POST', '/api/manuscripts/:id/publish', 'owner', ({ params, body, user }) => reschedule(params.id, body.date, user))
  route('POST', '/api/manuscripts/:id/version', 'staff', ({ params, body, user }) => { const m = ms(params.id); addVersion(m.id, link(body.link), str(body.note, 'What changed', 300), user.name) })

  route('GET', '/api/public/info', 'anyone', () => ({ press: setting('press'), open: setting('open') === 'yes', reply: setting('reply') }))
  route('POST', '/api/public/submit', 'anyone', ({ body, req }) => { limit('submit:' + req.socket.remoteAddress, 5); submit(body); return { ok: true } })
  const byToken = (t) => { const m = get('SELECT * FROM manuscripts WHERE token=?', t); must(m, 'That link does not work', 404); return m }
  const authorView = (m) => ({ press: setting('press'), title: m.title, author: m.author, stage: m.stage, sent: m.sent, publish: m.publish, letter: m.letter, steps: all('SELECT name, due, done FROM steps WHERE manuscript_id=? ORDER BY position', m.id) })
  route('GET', '/api/public/ms/:token', 'anyone', ({ params }) => authorView(byToken(params.token)))
  route('POST', '/api/public/ms/:token', 'anyone', ({ params, body, req }) => { limit('version:' + req.socket.remoteAddress, 10); const m = byToken(params.token); must(['editing', 'proofing'].includes(m.stage), 'We are not taking new files for this', 409); addVersion(m.id, link(body.link), str(body.note, 'What changed', 300), 'author'); emit('version.added', { title: m.title }); return authorView(m) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'manuscripts', description: 'Manuscripts with stage, scores and next production step', inputSchema: object({}), run: (_a, _c, user) => list(user) },
    { name: 'manuscript', description: 'One manuscript with reports, schedule and versions', inputSchema: object({ id: s }, ['id']), run: (a, _c, user) => { const { token, ...v } = view(ms(a.id), user); return v } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Proofroom is running: http://localhost:${await build().listen()}`)
