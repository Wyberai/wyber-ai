// Changedock: release notes. Versioned releases, scheduled publishing, a public
// changelog with a feed, email subscribers who confirm, and reader reactions.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { createApp, id, must, str, text, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY, version TEXT UNIQUE NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', publish_at INTEGER, published INTEGER, author TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY, release_id TEXT NOT NULL REFERENCES releases(id) ON DELETE CASCADE, kind TEXT NOT NULL, body TEXT NOT NULL, position INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS subscribers(email TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reactions(release_id TEXT NOT NULL REFERENCES releases(id) ON DELETE CASCADE, visitor TEXT NOT NULL, mood TEXT NOT NULL, PRIMARY KEY(release_id, visitor));
`
const KINDS = ['new', 'improved', 'fixed', 'breaking']
const MOODS = ['love', 'ok', 'confused']

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'changedock', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3017), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => defaults(run, { product: 'Lumen', tagline: 'What we shipped, and why.' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['product', 'tagline'] })

  const release = (rid) => { const r = get('SELECT * FROM releases WHERE id=?', String(rid)); must(r, 'Release not found', 404); return r }
  const entries = (rid) => all('SELECT kind, body FROM entries WHERE release_id=? ORDER BY position', rid)
  const moods = (rid) => Object.fromEntries(all('SELECT mood, COUNT(*) n FROM reactions WHERE release_id=? GROUP BY mood', rid).map((m) => [m.mood, m.n]))
  const parts = (v) => v.split('.').map(Number)
  const compare = (a, b) => { const x = parts(a), y = parts(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] }
  const latest = () => all('SELECT version FROM releases').map((r) => r.version).sort(compare).pop()
  // Breaking changes move the first number, new features the second.
  const suggest = (list) => {
    const [a, b, c] = latest() ? parts(latest()) : [0, 0, 0]
    return list.some((e) => e.kind === 'breaking') ? `${a + 1}.0.0` : list.some((e) => e.kind === 'new') ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`
  }

  function publish(r) {
    run("UPDATE releases SET status='published', published=?, publish_at=NULL WHERE id=?", now().getTime(), r.id)
    const body = entries(r.id).map((e) => `${e.kind}: ${e.body}`).join('\n')
    for (const s of all('SELECT email, token FROM subscribers WHERE confirmed=1')) notify(s.email, `${setting('product')} ${r.version}: ${r.title}`, `${body}\n\nStop these emails: /?unsubscribe=${s.token}`)
    emit('release.published', { version: r.version, title: r.title })
  }
  // Anything whose time has come is published before it is read.
  const due = () => { for (const r of all("SELECT * FROM releases WHERE status='scheduled' AND publish_at<=?", now().getTime())) tx(() => publish(r)) }

  function save(rid, body, who) {
    const list = Array.isArray(body.entries) ? body.entries : []
    must(list.length && list.length <= 60, 'Add at least one change')
    for (const e of list) must(KINDS.includes(e.kind), 'Unknown kind of change')
    const version = text(body.version, 20) || suggest(list)
    must(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version), 'A version looks like 2.1.0')
    must(!get('SELECT 1 FROM releases WHERE version=? AND id<>?', version, rid ?? ''), `Version ${version} already exists`, 409)
    return tx(() => {
      const nid = rid ?? id()
      if (rid) { release(rid); run('UPDATE releases SET version=?, title=? WHERE id=?', version, str(body.title, 'Title', 160), rid); run('DELETE FROM entries WHERE release_id=?', rid) }
      else run('INSERT INTO releases(id,version,title,author,created) VALUES(?,?,?,?,?)', nid, version, str(body.title, 'Title', 160), who, now().getTime())
      list.forEach((e, i) => run('INSERT INTO entries VALUES(?,?,?,?,?)', id(), nid, e.kind, str(e.body, 'Description', 500), i))
      return { id: nid, version }
    })
  }
  function schedule(rid, at, user) {
    const r = release(rid)
    must(r.status !== 'published', 'Already published', 409)
    if (at) {
      const t = new Date(at).getTime()
      must(t > now().getTime(), 'Choose a time in the future')
      run("UPDATE releases SET status='scheduled', publish_at=? WHERE id=?", t, r.id)
    } else tx(() => publish(r))
    audit(user.name, `${at ? 'scheduled' : 'published'} ${r.version}`)
  }
  const list = () => { due(); return all('SELECT * FROM releases ORDER BY COALESCE(published, publish_at, created) DESC').map((r) => ({ ...r, entries: entries(r.id), moods: moods(r.id) })) }
  const feed = () => { due(); return all("SELECT * FROM releases WHERE status='published' ORDER BY published DESC LIMIT 50").map((r) => ({ id: r.id, version: r.version, title: r.title, date: isoDay(new Date(r.published)), entries: entries(r.id), moods: moods(r.id) })) }

  route('GET', '/api/releases', 'staff', list)
  route('GET', '/api/next-version', 'staff', ({ query }) => ({ version: suggest([{ kind: query.get('kind') ?? 'fixed' }]) }))
  route('POST', '/api/releases', 'staff', ({ body, user }) => save(null, body, user.name))
  route('PATCH', '/api/releases/:id', 'staff', ({ params, body, user }) => { must(release(params.id).status !== 'published' || user.role === 'owner', 'Only the owner can change a published release', 403); return save(params.id, body, user.name) })
  route('POST', '/api/releases/:id/publish', 'owner', ({ params, body, user }) => schedule(params.id, body.at, user))
  route('DELETE', '/api/releases/:id', 'owner', ({ params }) => { must(release(params.id).status !== 'published', 'Published releases stay on record', 409); run('DELETE FROM releases WHERE id=?', params.id) })
  route('GET', '/api/subscribers', 'owner', () => all('SELECT email, confirmed, created FROM subscribers ORDER BY created DESC'))

  route('GET', '/api/public/changelog', 'anyone', () => ({ product: setting('product'), tagline: setting('tagline'), releases: feed() }))
  // The same answer whether or not the address is already on the list.
  route('POST', '/api/public/subscribe', 'anyone', ({ body, req }) => {
    limit('sub:' + req.socket.remoteAddress, 6)
    const to = email(body.email)
    if (!get('SELECT 1 FROM subscribers WHERE email=?', to)) {
      const token = id() + id()
      run('INSERT INTO subscribers(email,token,created) VALUES(?,?,?)', to, token, now().getTime())
      notify(to, `Confirm updates from ${setting('product')}`, `Confirm: /?confirm=${token}`)
    }
    return { ok: true }
  })
  route('POST', '/api/public/confirm/:token', 'anyone', ({ params }) => { must(run('UPDATE subscribers SET confirmed=1 WHERE token=?', params.token).changes, 'That link does not work', 404); return { ok: true } })
  route('POST', '/api/public/unsubscribe/:token', 'anyone', ({ params }) => { run('DELETE FROM subscribers WHERE token=?', params.token); return { ok: true } })
  route('POST', '/api/public/react/:id', 'anyone', ({ params, body, req }) => {
    limit('react:' + req.socket.remoteAddress, 40)
    const r = release(params.id)
    must(r.status === 'published' && MOODS.includes(body.mood), 'Not available', 404)
    // One vote a reader, without keeping their address.
    const visitor = createHash('sha256').update(`${r.id}|${req.socket.remoteAddress}|${req.headers['user-agent'] ?? ''}`).digest('hex').slice(0, 24)
    run('INSERT INTO reactions VALUES(?,?,?) ON CONFLICT(release_id,visitor) DO UPDATE SET mood=excluded.mood', r.id, visitor, body.mood)
    return moods(r.id)
  })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'list_releases', description: 'All releases with their changes', inputSchema: object({}), run: () => list() },
    { name: 'draft_release', description: 'Write a draft; entries have kind (new, improved, fixed, breaking) and body. Version is chosen if omitted. The owner publishes.', inputSchema: object({ title: s, version: s, entries: { type: 'array', items: { type: 'object' } } }, ['title', 'entries']), run: (a, _, user) => save(null, a, user.name) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Changedock is running: http://localhost:${await build().listen()}`)
