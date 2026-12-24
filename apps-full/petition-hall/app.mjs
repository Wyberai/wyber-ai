// Petition Hall: campaigns. Drafts, public signing confirmed by email link, one
// signature per address, private details kept private, delivery and response.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, ask TEXT NOT NULL, to_whom TEXT NOT NULL, goal INTEGER NOT NULL, closes TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'draft', response TEXT NOT NULL DEFAULT '', delivered TEXT);
CREATE TABLE IF NOT EXISTS signatures(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, campaign TEXT NOT NULL REFERENCES campaigns(id), name TEXT NOT NULL, email TEXT NOT NULL, area TEXT NOT NULL, comment TEXT NOT NULL DEFAULT '', public INTEGER NOT NULL, updates INTEGER NOT NULL, confirmed INTEGER, UNIQUE(campaign, email));
CREATE TABLE IF NOT EXISTS news(campaign TEXT NOT NULL, date TEXT NOT NULL, body TEXT NOT NULL);
`
export const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'campaign'
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'petition-hall', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3096), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { organiser: 'Weaver Street Neighbours' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['organiser'] })
  const today = () => isoDay(now())

  const campaign = (c) => { const x = get('SELECT * FROM campaigns WHERE id=?', String(c)); must(x, 'Campaign not found', 404); return x }
  const count = (cid) => get('SELECT COUNT(*) n FROM signatures WHERE campaign=? AND confirmed IS NOT NULL', cid).n
  const open = (c) => c.stage === 'open' && c.closes >= today()
  const shape = (c) => ({ ...c, signatures: count(c.id), pending: get('SELECT COUNT(*) n FROM signatures WHERE campaign=? AND confirmed IS NULL', c.id).n, open: open(c) })
  const campaigns = () => all('SELECT * FROM campaigns ORDER BY rowid DESC').map(shape)
  const momentum = (cid) => Array.from({ length: 14 }, (_, i) => { const d = addDays(today(), i - 13); const from = new Date(d + 'T00:00:00').getTime(); return { date: d, n: get('SELECT COUNT(*) n FROM signatures WHERE campaign=? AND confirmed>=? AND confirmed<?', cid, from, from + 864e5).n } })

  const create = (b) => tx(() => { const title = str(b.title, 'Title', 140); const closes = day(b.closes); must(closes > today(), 'Closing date must be ahead'); let slug = slugify(title), n = 1; while (get('SELECT 1 FROM campaigns WHERE slug=?', slug)) slug = slugify(title) + '-' + ++n; const cid = id(); run('INSERT INTO campaigns(id,slug,title,ask,to_whom,goal,closes) VALUES(?,?,?,?,?,?,?)', cid, slug, title, str(b.ask, 'What you are asking for', 5000), str(b.to_whom, 'Who it is for', 140), int(b.goal, 'Goal', 10, 1e7), closes); return { id: cid, slug } })
  // Wording is fixed once people can sign it.
  const edit = (cid, b) => { const c = campaign(cid); must(c.stage === 'draft', 'People have been signing this wording: it cannot change', 409); run('UPDATE campaigns SET title=?, ask=? WHERE id=?', str(b.title, 'Title', 140), str(b.ask, 'What you are asking for', 5000), c.id) }
  const move = (cid, to, b, user) => tx(() => {
    const c = campaign(cid)
    if (to === 'open') { must(c.stage === 'draft', 'Already opened', 409); run("UPDATE campaigns SET stage='open' WHERE id=?", c.id) }
    else if (to === 'delivered') { must(c.stage === 'open', 'Not open', 409); must(count(c.id) > 0, 'Nobody has signed', 409); run("UPDATE campaigns SET stage='delivered', delivered=? WHERE id=?", today(), c.id) }
    else { must(to === 'answered', 'Unknown step'); must(c.stage === 'delivered', 'Deliver it first', 409); run("UPDATE campaigns SET stage='answered', response=? WHERE id=?", str(b.response, 'The response', 5000), c.id) }
    audit(user.name, `${c.title}: ${to}`); emit('campaign.' + to, { title: c.title, signatures: count(c.id) })
  })
  const tell = (cid, body) => tx(() => { const c = campaign(cid); must(c.stage !== 'draft', 'Not open yet', 409); const msg = str(body, 'Update', 3000); run('INSERT INTO news VALUES(?,?,?)', c.id, today(), msg); const to = all('SELECT email, token FROM signatures WHERE campaign=? AND confirmed IS NOT NULL AND updates=1', c.id); for (const s of to) notify(s.email, `Update: ${c.title}`, `${msg}\n\nRemove your signature: /?remove=${s.token}`); return { sent: to.length } })

  route('GET', '/api/campaigns', 'staff', () => ({ today: today(), campaigns: campaigns() }))
  route('GET', '/api/campaigns/:id', 'staff', ({ params }) => { const c = campaign(params.id); return { ...shape(c), momentum: momentum(c.id), comments: all("SELECT name, comment, area FROM signatures WHERE campaign=? AND confirmed IS NOT NULL AND comment<>'' ORDER BY confirmed DESC LIMIT 30", c.id), areas: all("SELECT area, COUNT(*) n FROM signatures WHERE campaign=? AND confirmed IS NOT NULL GROUP BY area ORDER BY n DESC LIMIT 10", c.id), news: all('SELECT date, body FROM news WHERE campaign=? ORDER BY rowid DESC', c.id) } })
  // The handover list has names and areas, never email addresses.
  route('GET', '/api/campaigns/:id/list', 'owner', ({ params, user }) => { const c = campaign(params.id); audit(user.name, `exported signatures for ${c.title}`); return all('SELECT name, area, confirmed FROM signatures WHERE campaign=? AND confirmed IS NOT NULL ORDER BY confirmed', c.id) })
  route('POST', '/api/campaigns', 'staff', ({ body }) => create(body))
  route('POST', '/api/campaigns/:id/edit', 'staff', ({ params, body }) => edit(params.id, body))
  route('POST', '/api/campaigns/:id/move', 'owner', ({ params, body, user }) => move(params.id, body.to, body, user))
  route('POST', '/api/campaigns/:id/news', 'owner', ({ params, body }) => tell(params.id, body.body))

  const published = (slug) => { const c = get("SELECT * FROM campaigns WHERE slug=? AND stage<>'draft'", slug); must(c, 'Campaign not found', 404); return c }
  const view = (c) => ({ organiser: setting('organiser'), title: c.title, ask: c.ask, to: c.to_whom, goal: c.goal, closes: c.closes, stage: c.stage, open: open(c), signatures: count(c.id), response: c.response, delivered: c.delivered, names: all('SELECT name, area, comment FROM signatures WHERE campaign=? AND confirmed IS NOT NULL AND public=1 ORDER BY confirmed DESC LIMIT 30', c.id), news: all('SELECT date, body FROM news WHERE campaign=? ORDER BY rowid DESC', c.id) })
  route('GET', '/api/public/campaigns', 'anyone', () => ({ organiser: setting('organiser'), campaigns: campaigns().filter((c) => c.stage !== 'draft').map((c) => ({ slug: c.slug, title: c.title, goal: c.goal, signatures: c.signatures, stage: c.stage, open: c.open })) }))
  route('GET', '/api/public/campaigns/:slug', 'anyone', ({ params }) => view(published(params.slug)))
  route('POST', '/api/public/campaigns/:slug', 'anyone', ({ params, body, req }) => { limit('sign:' + req.socket.remoteAddress, 8); const c = published(params.slug); must(open(c), 'Signing has closed', 409); must(body.consent === true, 'Tick the box to say how your details are used'); const to = email(body.email); const name = str(body.name, 'Name', 80), area = str(body.area, 'Town or postcode area', 60); tx(() => { const old = get('SELECT * FROM signatures WHERE campaign=? AND email=?', c.id, to); if (old?.confirmed) return; const token = old?.token ?? id() + id(); if (!old) run('INSERT INTO signatures(id,token,campaign,name,email,area,comment,public,updates) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, c.id, name, to, area, text(body.comment, 300), body.public ? 1 : 0, body.updates ? 1 : 0); notify(to, `Confirm your signature: ${c.title}`, `/?confirm=${token}\n\nIf this was not you, ignore this message.`) }); return { ok: true } })
  route('POST', '/api/public/confirm/:token', 'anyone', ({ params }) => { const s = get('SELECT * FROM signatures WHERE token=?', params.token); must(s, 'That link does not work', 404); const c = campaign(s.campaign); if (!s.confirmed) { must(open(c), 'Signing has closed', 409); run('UPDATE signatures SET confirmed=? WHERE id=?', now().getTime(), s.id); const n = count(c.id); if (n === c.goal) emit('campaign.goal_reached', { title: c.title, signatures: n }) } return { slug: c.slug, title: c.title } })
  route('POST', '/api/public/remove/:token', 'anyone', ({ params }) => { const r = run('DELETE FROM signatures WHERE token=?', params.token); must(r.changes, 'That signature is already gone', 404); return { ok: true } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'campaigns', description: 'Campaigns with stage, signatures, goal and closing date', inputSchema: object({}), run: () => campaigns().map((c) => ({ title: c.title, stage: c.stage, signatures: c.signatures, goal: c.goal, awaitingConfirmation: c.pending, closes: c.closes })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Petition Hall is running: http://localhost:${await build().listen()}`)
