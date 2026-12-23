// Sprintloom: projects, backlog, sprints, a board with work limits, burndown.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, name TEXT NOT NULL, next INTEGER NOT NULL DEFAULT 1, wip INTEGER NOT NULL DEFAULT 4);
CREATE TABLE IF NOT EXISTS sprints(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL, goal TEXT NOT NULL DEFAULT '', start TEXT, finish TEXT, state TEXT NOT NULL DEFAULT 'planned', committed INTEGER NOT NULL DEFAULT 0, completed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS issues(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), ref TEXT UNIQUE NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', type TEXT NOT NULL, priority TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'todo', assignee TEXT, sprint_id TEXT REFERENCES sprints(id), rank REAL NOT NULL, created INTEGER NOT NULL, done_on TEXT);
CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY, issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE, who TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
`
const STATUS = ['todo', 'doing', 'review', 'done']
const TYPES = ['story', 'bug', 'chore']
const PRIORITY = ['low', 'medium', 'high', 'urgent']
const one = (list, value, fallback) => (value === undefined ? fallback : (must(list.includes(value), `Choose one of: ${list.join(', ')}`), value))

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'sprintloom', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3003), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { team: 'Kestrel Team' })
      if (process.env.SAMPLE === 'off') return
      run("INSERT OR IGNORE INTO projects(id,key,name,next) VALUES('p1','WEB','Customer website',7)")
      const sample = [['Redesign the pricing page', 'story', 'high', 5], ['Checkout button stays grey after coupon', 'bug', 'urgent', 3], ['Upgrade the image library', 'chore', 'low', 2], ['Saved addresses at checkout', 'story', 'medium', 8], ['Search returns archived products', 'bug', 'high', 3], ['Write release notes template', 'chore', 'low', 1]]
      sample.forEach(([title, type, priority, points], i) => run('INSERT OR IGNORE INTO issues(id,project_id,ref,title,type,priority,points,rank,created) VALUES(?,?,?,?,?,?,?,?,?)', 'i' + i, 'p1', `WEB-${i + 1}`, title, type, priority, points, i + 1, Date.now()))
    } })
  const { route, all, get, run, tx, audit, emit, now } = app
  common(app, { editable: ['team'], onRemove: (uid) => run("UPDATE issues SET assignee=NULL WHERE assignee=? AND status<>'done'", uid) })
  const today = () => isoDay(now())

  const ISSUE = `SELECT i.id, i.project_id projectId, i.ref, i.title, i.body, i.type, i.priority, i.points, i.status, i.assignee, u.name assigneeName, i.sprint_id sprintId, i.rank, i.done_on doneOn FROM issues i LEFT JOIN users u ON u.id=i.assignee`
  const project = (pid) => { const p = get('SELECT * FROM projects WHERE id=?', pid); must(p, 'Project not found', 404); return p }
  const issue = (iid) => { const i = get(`${ISSUE} WHERE i.id=? OR i.ref=?`, iid, iid); must(i, 'Issue not found', 404); return i }
  const sprint = (sid) => { const s = get('SELECT * FROM sprints WHERE id=?', sid); must(s, 'Sprint not found', 404); return s }
  const person = (uid) => (uid ? (must(get('SELECT 1 FROM users WHERE id=? AND active=1', String(uid)), 'That person is not on the team'), String(uid)) : null)

  function createIssue(input, who) {
    const made = tx(() => {
      const p = project(input.projectId)
      const rank = (get('SELECT MAX(rank) r FROM issues WHERE project_id=?', p.id).r ?? 0) + 1
      const iid = id()
      run('INSERT INTO issues(id,project_id,ref,title,body,type,priority,points,assignee,rank,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)', iid, p.id, `${p.key}-${p.next}`, str(input.title, 'Title', 200), text(input.body, 8000), one(TYPES, input.type, 'story'), one(PRIORITY, input.priority, 'medium'), int(input.points ?? 0, 'Points', 0, 100), person(input.assignee), rank, now().getTime())
      run('UPDATE projects SET next=next+1 WHERE id=?', p.id)
      return iid
    })
    const i = issue(made)
    audit(who, `created ${i.ref}`)
    emit('issue.created', i)
    return i
  }

  function changeIssue(iid, body, who) {
    const before = issue(iid)
    tx(() => {
      const set = (column, value) => run(`UPDATE issues SET ${column}=? WHERE id=?`, value, before.id)
      if (body.title !== undefined) set('title', str(body.title, 'Title', 200))
      if (body.body !== undefined) set('body', text(body.body, 8000))
      if (body.type !== undefined) set('type', one(TYPES, body.type))
      if (body.priority !== undefined) set('priority', one(PRIORITY, body.priority))
      if (body.points !== undefined) set('points', int(body.points, 'Points', 0, 100))
      if (body.assignee !== undefined) set('assignee', person(body.assignee))
      if (body.sprintId !== undefined) {
        if (body.sprintId) { const s = sprint(body.sprintId); must(s.project_id === before.projectId && s.state !== 'closed', 'That sprint cannot take this issue', 409); set('sprint_id', s.id) }
        else set('sprint_id', null)
      }
      if (body.status !== undefined && body.status !== before.status) {
        one(STATUS, body.status)
        if (body.status === 'doing') {
          const limit = project(before.projectId).wip
          const busy = get("SELECT COUNT(*) n FROM issues WHERE project_id=? AND status='doing'", before.projectId).n
          must(busy < limit, `"In progress" is full (limit ${limit}). Finish something first.`, 409)
        }
        set('status', body.status)
        set('done_on', body.status === 'done' ? today() : null)
      }
      // Backlog order: put this issue just above another one.
      if (body.above) {
        const next = issue(body.above)
        const prev = get('SELECT MAX(rank) r FROM issues WHERE project_id=? AND rank<? AND id<>?', next.projectId, next.rank, before.id).r ?? next.rank - 1
        set('rank', (prev + next.rank) / 2)
      }
    })
    const after = issue(before.id)
    if (after.status !== before.status) { audit(who, `${after.ref}: ${before.status} to ${after.status}`); emit('issue.moved', after) }
    return after
  }

  function startSprint(sid, who) {
    tx(() => {
      const s = sprint(sid)
      must(s.state === 'planned', 'This sprint has already started', 409)
      must(!get("SELECT 1 FROM sprints WHERE project_id=? AND state='active'", s.project_id), 'Complete the running sprint first', 409)
      const points = get('SELECT COALESCE(SUM(points),0) p, COUNT(*) n FROM issues WHERE sprint_id=?', s.id)
      must(points.n, 'Add some work to the sprint first', 409)
      run("UPDATE sprints SET state='active', start=?, finish=?, committed=? WHERE id=?", today(), s.finish && s.finish > today() ? s.finish : addDays(today(), 14), points.p, s.id)
    })
    audit(who, `started ${sprint(sid).name}`)
  }

  // Finished points stay with the sprint; anything unfinished goes back to the backlog.
  function completeSprint(sid, who) {
    const result = tx(() => {
      const s = sprint(sid)
      must(s.state === 'active', 'That sprint is not running', 409)
      const done = get("SELECT COALESCE(SUM(points),0) p FROM issues WHERE sprint_id=? AND status='done'", s.id).p
      const carried = get("SELECT COUNT(*) n FROM issues WHERE sprint_id=? AND status<>'done'", s.id).n
      run("UPDATE issues SET sprint_id=NULL, status='todo' WHERE sprint_id=? AND status<>'done'", s.id)
      run("UPDATE sprints SET state='closed', completed=?, finish=? WHERE id=?", done, today(), s.id)
      return { completed: done, carried }
    })
    audit(who, `completed ${sprint(sid).name}`)
    emit('sprint.completed', { id: sid, ...result })
    return result
  }

  function burndown(sid) {
    const s = sprint(sid)
    if (!s.start) return []
    const work = all('SELECT points, done_on FROM issues WHERE sprint_id=?', sid)
    const total = Math.max(s.committed, work.reduce((n, w) => n + w.points, 0))
    const days = []
    for (let d = s.start; d <= s.finish && days.length < 100; d = addDays(d, 1)) days.push(d)
    return days.map((d, i) => ({ date: d, ideal: Math.round(total * (1 - i / Math.max(1, days.length - 1)) * 10) / 10, left: d > today() ? null : total - work.filter((w) => w.done_on && w.done_on <= d).reduce((n, w) => n + w.points, 0) }))
  }

  route('GET', '/api/projects', 'staff', () => all('SELECT id, key, name, wip FROM projects ORDER BY name'))
  route('POST', '/api/projects', 'owner', ({ body }) => {
    const key = str(body.key, 'Key', 6).toUpperCase()
    must(/^[A-Z]{2,6}$/.test(key), 'The key is 2 to 6 letters')
    must(!get('SELECT 1 FROM projects WHERE key=?', key), 'That key is taken', 409)
    const pid = id()
    run('INSERT INTO projects(id,key,name) VALUES(?,?,?)', pid, key, str(body.name, 'Name', 80))
    return { id: pid }
  })
  route('PATCH', '/api/projects/:id', 'owner', ({ params, body }) => { project(params.id); run('UPDATE projects SET name=?, wip=? WHERE id=?', str(body.name, 'Name', 80), int(body.wip, 'Work limit', 1, 50), params.id) })
  route('GET', '/api/projects/:id/work', 'staff', ({ params }) => ({
    project: project(params.id), issues: all(`${ISSUE} WHERE i.project_id=? ORDER BY i.rank`, params.id),
    sprints: all('SELECT id, name, goal, start, finish, state, committed, completed FROM sprints WHERE project_id=? ORDER BY rowid', params.id),
  }))
  route('POST', '/api/issues', 'staff', ({ body, user }) => createIssue(body, user.name))
  route('GET', '/api/issues/:id', 'staff', ({ params }) => { const i = issue(params.id); return { ...i, comments: all('SELECT who, body, at FROM comments WHERE issue_id=? ORDER BY at', i.id) } })
  route('PATCH', '/api/issues/:id', 'staff', ({ params, body, user }) => changeIssue(params.id, body, user.name))
  route('DELETE', '/api/issues/:id', 'owner', ({ params, user }) => { const i = issue(params.id); run('DELETE FROM issues WHERE id=?', i.id); audit(user.name, `deleted ${i.ref}`) })
  route('POST', '/api/issues/:id/comments', 'staff', ({ params, body, user }) => { run('INSERT INTO comments VALUES(?,?,?,?,?)', id(), issue(params.id).id, user.name, str(body.body, 'Comment', 4000), now().getTime()) })
  route('POST', '/api/sprints', 'staff', ({ body }) => {
    project(body.projectId)
    const sid = id()
    run('INSERT INTO sprints(id,project_id,name,goal,finish) VALUES(?,?,?,?,?)', sid, body.projectId, str(body.name, 'Name', 80), text(body.goal, 300), body.finish ? day(body.finish) : null)
    return { id: sid }
  })
  route('POST', '/api/sprints/:id/start', 'staff', ({ params, user }) => startSprint(params.id, user.name))
  route('POST', '/api/sprints/:id/complete', 'staff', ({ params, user }) => completeSprint(params.id, user.name))
  route('GET', '/api/sprints/:id/burndown', 'staff', ({ params }) => burndown(params.id))
  route('GET', '/api/mine', 'staff', ({ user }) => all(`${ISSUE} WHERE i.assignee=? AND i.status<>'done' ORDER BY i.rank`, user.id))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'list_projects', description: 'Projects with their ids', inputSchema: object({}), run: () => all('SELECT id, key, name FROM projects') },
    { name: 'list_issues', description: 'Open issues of a project', inputSchema: object({ projectId: s }, ['projectId']), run: (a) => all(`${ISSUE} WHERE i.project_id=? AND i.status<>'done' ORDER BY i.rank`, String(a.projectId)) },
    { name: 'create_issue', description: 'Add a story, bug or chore to the backlog', inputSchema: object({ projectId: s, title: s, body: s, type: s, priority: s, points: { type: 'integer' } }, ['projectId', 'title']), run: (a, _, user) => createIssue(a, user.name) },
    { name: 'update_issue', description: 'Change status (todo, doing, review, done), points, priority or sprint. id may be the reference, like WEB-3', inputSchema: object({ id: s, status: s, priority: s, sprintId: s }, ['id']), run: (a, _, user) => changeIssue(a.id, a, user.name) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = await build().listen()
  console.log(`Sprintloom is running: http://localhost:${port}`)
}
