// Deskwise: a help desk. Tickets with reply targets, private notes, a tracking
// link for the customer, canned replies, help articles and ratings.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS tickets(number INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, subject TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', priority TEXT NOT NULL DEFAULT 'normal', topic TEXT NOT NULL DEFAULT 'General',
  assignee TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, first_due INTEGER NOT NULL, solve_due INTEGER NOT NULL, first_reply INTEGER, solved INTEGER, rating INTEGER, rating_note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, ticket INTEGER NOT NULL REFERENCES tickets(number) ON DELETE CASCADE, author TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS replies(id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS articles(id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 1, views INTEGER NOT NULL DEFAULT 0);
`
// Hours to first reply and to solve, by priority.
const SLA = { urgent: [1, 8], high: [4, 24], normal: [8, 72], low: [24, 168] }
const STATUS = ['new', 'open', 'waiting', 'solved', 'closed']
const HOUR = 36e5

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'deskwise', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3004), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { business: 'Fernway Support' })
      if (process.env.SAMPLE === 'off') return
      run("INSERT OR IGNORE INTO replies VALUES('r1','Ask for a screenshot','Thanks for getting in touch. Could you send a screenshot of what you see?'),('r2','Fixed, please check','We have made a fix. Could you try again and tell us how it goes?')")
      run("INSERT OR IGNORE INTO articles(id,title,body) VALUES('a1','Resetting your password','Open the sign-in page, choose Forgot password, and follow the link we send. The link works for one hour.'),('a2','Changing your billing details','Go to Account, then Billing. Changes apply from your next invoice.')")
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['business'], onRemove: (uid) => run("UPDATE tickets SET assignee=NULL WHERE assignee=? AND status NOT IN ('solved','closed')", uid) })

  const TICKET = `SELECT t.number, t.token, t.subject, t.name, t.email, t.status, t.priority, t.topic, t.assignee, u.name assigneeName, t.created, t.updated, t.first_due firstDue, t.solve_due solveDue, t.first_reply firstReply, t.solved, t.rating, t.rating_note ratingNote FROM tickets t LEFT JOIN users u ON u.id=t.assignee`
  // A target is missed when the deed happened late, or has not happened and is overdue.
  const shape = (t) => ({ ...t, firstLate: (t.firstReply ?? now().getTime()) > t.firstDue, solveLate: (t.solved ?? now().getTime()) > t.solveDue })
  const ticket = (n) => { const t = get(`${TICKET} WHERE t.number=?`, Number(n)); must(t, 'Ticket not found', 404); return shape(t) }
  const thread = (n, inside) => all(`SELECT author, kind, body, at FROM messages WHERE ticket=? ${inside ? '' : "AND kind<>'note'"} ORDER BY at, rowid`, n)
  const say = (n, author, kind, body) => run('INSERT INTO messages VALUES(?,?,?,?,?,?)', id(), n, author, kind, body, now().getTime())

  function open(input, by) {
    const priority = SLA[input.priority] ? input.priority : 'normal'
    const t = now().getTime(), token = id() + id()
    const number = tx(() => {
      const r = run('INSERT INTO tickets(token,subject,name,email,priority,topic,created,updated,first_due,solve_due) VALUES(?,?,?,?,?,?,?,?,?,?)', token, str(input.subject, 'Subject', 200), str(input.name, 'Name', 120), email(input.email), priority, text(input.topic, 60) || 'General', t, t, t + SLA[priority][0] * HOUR, t + SLA[priority][1] * HOUR)
      const n = Number(r.lastInsertRowid)
      say(n, input.name, 'customer', str(input.message, 'Message', 8000))
      return n
    })
    notify(email(input.email), `We have your request #${number}`, `Follow it and reply here: /?ticket=${token}`)
    audit(by, `opened ticket #${number}`)
    emit('ticket.created', { number, subject: input.subject, priority })
    return { number, token }
  }

  function reply(n, { body, note, status }, user) {
    const t = ticket(n)
    must(t.status !== 'closed', 'This ticket is closed', 409)
    const clean = str(body, 'Reply', 8000)
    tx(() => {
      say(t.number, user.name, note ? 'note' : 'agent', clean)
      run('UPDATE tickets SET updated=? WHERE number=?', now().getTime(), t.number)
      if (!note) {
        run('UPDATE tickets SET first_reply=COALESCE(first_reply, ?), assignee=COALESCE(assignee, ?) WHERE number=?', now().getTime(), user.viaKey ? null : user.id, t.number)
        change(t.number, { status: status ?? 'waiting' }, user)
      }
    })
    if (!note) { notify(t.email, `Reply on #${t.number}: ${t.subject}`, `${clean} — Answer at /?ticket=${t.token}`); emit('ticket.replied', { number: t.number }) }
    return ticket(t.number)
  }

  function change(n, body, user) {
    const t = ticket(n)
    const set = (column, value) => run(`UPDATE tickets SET ${column}=?, updated=? WHERE number=?`, value, now().getTime(), t.number)
    if (body.status !== undefined && body.status !== t.status) {
      must(STATUS.includes(body.status), 'Unknown status')
      must(t.status !== 'closed', 'A closed ticket stays closed', 409)
      set('status', body.status)
      set('solved', ['solved', 'closed'].includes(body.status) ? t.solved ?? now().getTime() : null)
      if (body.status === 'solved') notify(t.email, `Solved: #${t.number}`, `Tell us how we did: /?ticket=${t.token}`)
      audit(user.name, `#${t.number}: ${t.status} to ${body.status}`)
      emit('ticket.' + body.status, { number: t.number })
    }
    if (body.priority !== undefined && body.priority !== t.priority) {
      must(SLA[body.priority], 'Unknown priority')
      set('priority', body.priority)
      set('first_due', t.created + SLA[body.priority][0] * HOUR)
      set('solve_due', t.created + SLA[body.priority][1] * HOUR)
    }
    if (body.assignee !== undefined) {
      must(!body.assignee || get('SELECT 1 FROM users WHERE id=? AND active=1', String(body.assignee)), 'That person is not on the team')
      set('assignee', body.assignee || null)
    }
    return ticket(t.number)
  }

  function report() {
    const list = all(TICKET).map(shape)
    const solved = list.filter((t) => t.solved)
    const replied = list.filter((t) => t.firstReply)
    const rated = list.filter((t) => t.rating)
    const hours = (rows, key) => (rows.length ? Math.round((rows.reduce((n, t) => n + t[key] - t.created, 0) / rows.length / HOUR) * 10) / 10 : null)
    const count = (key) => Object.entries(list.reduce((m, t) => ((m[t[key] ?? 'No one'] = (m[t[key] ?? 'No one'] ?? 0) + 1), m), {})).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
    return {
      open: list.filter((t) => !['solved', 'closed'].includes(t.status)).length, solved: solved.length,
      firstReplyHours: hours(replied, 'firstReply'), solveHours: hours(solved, 'solved'),
      onTime: replied.length ? Math.round((replied.filter((t) => !t.firstLate).length / replied.length) * 100) : null,
      rating: rated.length ? Math.round((rated.reduce((n, t) => n + t.rating, 0) / rated.length) * 10) / 10 : null,
      byTopic: count('topic'), byAgent: count('assigneeName'), byPriority: count('priority'),
    }
  }

  route('GET', '/api/tickets', 'staff', () => all(`${TICKET} ORDER BY t.updated DESC LIMIT 2000`).map(shape))
  route('POST', '/api/tickets', 'staff', ({ body, user }) => open(body, user.name))
  route('GET', '/api/tickets/:number', 'staff', ({ params }) => { const t = ticket(params.number); return { ...t, messages: thread(t.number, true) } })
  route('PATCH', '/api/tickets/:number', 'staff', ({ params, body, user }) => change(params.number, body, user))
  route('POST', '/api/tickets/:number/reply', 'staff', ({ params, body, user }) => reply(params.number, body, user))
  route('GET', '/api/report', 'staff', report)

  for (const [kind, table] of [['replies', 'replies'], ['articles', 'articles']]) {
    route('GET', '/api/' + kind, 'staff', () => all(`SELECT * FROM ${table} ORDER BY title`))
    route('DELETE', `/api/${kind}/:id`, 'owner', ({ params }) => { run(`DELETE FROM ${table} WHERE id=?`, params.id) })
  }
  route('POST', '/api/replies', 'staff', ({ body }) => { run('INSERT INTO replies VALUES(?,?,?)', id(), str(body.title, 'Title', 100), str(body.body, 'Reply', 4000)) })
  const article = (b) => [str(b.title, 'Title', 160), str(b.body, 'Article', 20000), b.published === false || b.published === 'false' ? 0 : 1]
  route('POST', '/api/articles', 'staff', ({ body }) => { run('INSERT INTO articles(id,title,body,published) VALUES(?,?,?,?)', id(), ...article(body)) })
  route('PATCH', '/api/articles/:id', 'staff', ({ params, body }) => { run('UPDATE articles SET title=?, body=?, published=? WHERE id=?', ...article(body), params.id) })

  // ── What customers can reach ──
  route('GET', '/api/public/help', 'anyone', ({ query }) => {
    const q = `%${String(query.q ?? '').replace(/[%_]/g, '').slice(0, 80)}%`
    return { business: setting('business'), articles: all('SELECT id, title, substr(body,1,160) summary FROM articles WHERE published=1 AND (title LIKE ? OR body LIKE ?) ORDER BY views DESC, title LIMIT 20', q, q) }
  })
  route('GET', '/api/public/help/:id', 'anyone', ({ params }) => {
    const a = get('SELECT title, body FROM articles WHERE id=? AND published=1', params.id)
    must(a, 'Article not found', 404)
    run('UPDATE articles SET views=views+1 WHERE id=?', params.id)
    return a
  })
  route('POST', '/api/public/tickets', 'anyone', ({ body, req }) => {
    limit('ticket:' + req.socket.remoteAddress, 6)
    // Customers cannot set their own priority.
    return open({ ...body, priority: 'normal' }, 'customer')
  })
  const mine = (token) => { const t = get(`${TICKET} WHERE t.token=?`, token); must(t, 'That link does not match a ticket', 404); return t }
  const view = (t) => ({ number: t.number, subject: t.subject, status: t.status, rating: t.rating, messages: thread(t.number, false) })
  route('GET', '/api/public/tickets/:token', 'anyone', ({ params }) => view(mine(params.token)))
  route('POST', '/api/public/tickets/:token', 'anyone', ({ params, body, req }) => {
    limit('reply:' + req.socket.remoteAddress, 12)
    const t = mine(params.token)
    if (body.rating !== undefined) {
      must(['solved', 'closed'].includes(t.status), 'You can rate once it is solved', 409)
      run('UPDATE tickets SET rating=?, rating_note=? WHERE number=?', int(body.rating, 'Rating', 1, 5), text(body.note, 500), t.number)
    } else {
      must(t.status !== 'closed', 'This ticket is closed. Please open a new one.', 409)
      tx(() => { say(t.number, t.name, 'customer', str(body.body, 'Message', 8000)); run("UPDATE tickets SET status='open', solved=NULL, updated=? WHERE number=?", now().getTime(), t.number) })
      emit('ticket.customer_replied', { number: t.number })
    }
    return view(mine(params.token))
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, n = { type: 'integer' }
  tools.push(
    { name: 'open_tickets', description: 'Tickets not yet solved, with reply targets', inputSchema: object({}), run: () => all(`${TICKET} WHERE t.status NOT IN ('solved','closed') ORDER BY t.first_due`).map(shape).map(({ token, ...t }) => t) },
    { name: 'read_ticket', description: 'One ticket with its whole thread', inputSchema: object({ number: n }, ['number']), run: (a) => { const { token, ...t } = ticket(a.number); return { ...t, messages: thread(t.number, true) } } },
    { name: 'add_note', description: 'Private note or draft, never sent to the customer', inputSchema: object({ number: n, body: s }, ['number', 'body']), run: (a, _, user) => { reply(a.number, { body: a.body, note: true }, user); return { ok: true } } },
    { name: 'reply_to_customer', description: 'Send a reply the customer will see', inputSchema: object({ number: n, body: s }, ['number', 'body']), run: (a, _, user) => { reply(a.number, { body: a.body }, user); return { ok: true } } },
    { name: 'search_articles', description: 'Find help articles', inputSchema: object({ q: s }), run: (a) => all('SELECT title, body FROM articles WHERE title LIKE ? OR body LIKE ? LIMIT 5', `%${a.q ?? ''}%`, `%${a.q ?? ''}%`) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = await build().listen()
  console.log(`Deskwise is running. Customer help page: http://localhost:${port}/?help   Team: http://localhost:${port}`)
}
