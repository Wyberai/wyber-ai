// Pressroom Nine: PR outreach. Journalists, pitches that never go twice to the
// same person, embargoes, opt-outs, follow-ups and coverage logged with reach.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS journalists(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, outlet TEXT NOT NULL, email TEXT UNIQUE NOT NULL, beat TEXT NOT NULL, optout INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS stories(id TEXT PRIMARY KEY, headline TEXT NOT NULL, body TEXT NOT NULL, embargo TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pitches(id TEXT PRIMARY KEY, story TEXT NOT NULL REFERENCES stories(id), journalist TEXT NOT NULL REFERENCES journalists(id), stage TEXT NOT NULL DEFAULT 'researching', angle TEXT NOT NULL, sent TEXT, follow TEXT, chased INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', UNIQUE(story, journalist));
CREATE TABLE IF NOT EXISTS coverage(id TEXT PRIMARY KEY, pitch TEXT NOT NULL REFERENCES pitches(id), title TEXT NOT NULL, url TEXT NOT NULL, date TEXT NOT NULL, reach INTEGER NOT NULL, tone TEXT NOT NULL);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pressroom-nine', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3074), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { agency: 'Pressroom Nine', weekly: '2' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['agency', 'weekly'] })
  const today = () => isoDay(now())

  const journalist = (j) => { const x = get('SELECT * FROM journalists WHERE id=?', String(j)); must(x, 'Journalist not found', 404); return x }
  const story = (s) => { const x = get('SELECT * FROM stories WHERE id=?', String(s)); must(x, 'Story not found', 404); return x }
  const pitch = (p) => { const x = get('SELECT * FROM pitches WHERE id=?', String(p)); must(x, 'Pitch not found', 404); return x }
  const recent = (jid) => get('SELECT COUNT(*) n FROM pitches WHERE journalist=? AND sent>?', jid, addDays(today(), -7)).n
  const pitches = () => all('SELECT p.*, j.name, j.outlet, s.headline, s.embargo FROM pitches p JOIN journalists j ON j.id=p.journalist JOIN stories s ON s.id=p.story ORDER BY p.rowid DESC').map((p) => ({ ...p, followDue: p.stage === 'sent' && !!p.follow && p.follow <= today() }))
  const totals = () => { const c = get('SELECT COUNT(*) n, COALESCE(SUM(reach),0) reach FROM coverage'); const sent = get('SELECT COUNT(*) n FROM pitches WHERE sent IS NOT NULL').n, replied = get("SELECT COUNT(*) n FROM pitches WHERE stage IN ('replied','covered')").n; return { pieces: c.n, reach: c.reach, replyRate: sent ? Math.round(replied / sent * 100) : null } }

  const draft = (b) => tx(() => { const s = story(b.story), j = journalist(b.journalist); must(!j.optout, `${j.name} has asked not to be pitched`, 409); must(!get('SELECT 1 FROM pitches WHERE story=? AND journalist=?', s.id, j.id), `${j.name} already has this story`, 409); run('INSERT INTO pitches(id,story,journalist,angle) VALUES(?,?,?,?)', id(), s.id, j.id, str(b.angle, 'Why it matters to them', 1000)) })
  // Nobody gets more than the weekly cap, and an opted out contact gets nothing.
  const send = (pid, user) => tx(() => { const p = pitch(pid), j = journalist(p.journalist), s = story(p.story); must(p.stage === 'researching', 'Already sent', 409); must(!j.optout, `${j.name} has asked not to be pitched`, 409); must(recent(j.id) < Number(setting('weekly')), `${j.name} has had ${setting('weekly')} pitches this week`, 409); run("UPDATE pitches SET stage='sent', sent=?, follow=? WHERE id=?", today(), addDays(today(), 3), p.id); notify(j.email, (s.embargo && s.embargo > today() ? `EMBARGOED to ${s.embargo}: ` : '') + s.headline, `${p.angle}\n\n${s.body}\n\nStop these emails: /?stop=${j.token}`); audit(user.name, `pitched ${s.headline} to ${j.name}`) })
  const chase = (pid) => tx(() => { const p = pitch(pid), j = journalist(p.journalist); must(p.stage === 'sent', 'Nothing to chase', 409); must(!j.optout, 'They have opted out', 409); must(!p.chased, 'One follow up is enough', 409); must(p.follow <= today(), `Follow up from ${p.follow}`, 409); run('UPDATE pitches SET chased=1, follow=NULL WHERE id=?', p.id); notify(j.email, `Following up: ${story(p.story).headline}`, `Stop these emails: /?stop=${j.token}`) })
  const reply = (pid, note) => { const p = pitch(pid); must(p.stage === 'sent', 'Not waiting for a reply', 409); run("UPDATE pitches SET stage='replied', note=?, follow=NULL WHERE id=?", str(note, 'What they said', 500), p.id) }
  const cover = (pid, b) => tx(() => { const p = pitch(pid), s = story(p.story); must(p.sent, 'It was never sent', 409); const date = day(b.date); must(date <= today(), 'That date has not happened'); const url = str(b.url, 'Link', 500); must(/^https?:\/\//i.test(url), 'Use a full web address'); must(['positive', 'neutral', 'negative'].includes(b.tone), 'Pick a tone'); run('INSERT INTO coverage VALUES(?,?,?,?,?,?,?)', id(), p.id, str(b.title, 'Headline', 200), url, date, int(b.reach ?? 0, 'Readers', 0, 1e10), b.tone); run("UPDATE pitches SET stage='covered', follow=NULL WHERE id=?", p.id); emit('coverage.logged', { headline: b.title, embargoBroken: !!(s.embargo && date < s.embargo) }) })
  const covered = () => all('SELECT c.*, j.outlet, j.name, s.headline story, s.embargo FROM coverage c JOIN pitches p ON p.id=c.pitch JOIN journalists j ON j.id=p.journalist JOIN stories s ON s.id=p.story ORDER BY c.date DESC').map((c) => ({ ...c, broke: !!(c.embargo && c.date < c.embargo) }))

  route('GET', '/api/desk', 'staff', () => ({ today: today(), pitches: pitches(), stories: all('SELECT * FROM stories ORDER BY created DESC'), journalists: all('SELECT * FROM journalists ORDER BY name').map((j) => ({ ...j, thisWeek: recent(j.id) })), totals: totals() }))
  route('POST', '/api/journalists', 'staff', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM journalists WHERE email=?', to), 'Already in the list', 409); run('INSERT INTO journalists(id,token,name,outlet,email,beat) VALUES(?,?,?,?,?,?)', id(), id() + id(), str(body.name, 'Name', 80), str(body.outlet, 'Outlet', 80), to, str(body.beat, 'Beat', 80)) })
  route('POST', '/api/stories', 'staff', ({ body }) => { run('INSERT INTO stories VALUES(?,?,?,?,?)', id(), str(body.headline, 'Headline', 200), str(body.body, 'Release', 20000), body.embargo ? day(body.embargo) : null, now().getTime()) })
  route('POST', '/api/pitches', 'staff', ({ body }) => draft(body))
  route('POST', '/api/pitches/:id/send', 'staff', ({ params, user }) => send(params.id, user))
  route('POST', '/api/pitches/:id/chase', 'staff', ({ params }) => chase(params.id))
  route('POST', '/api/pitches/:id/reply', 'staff', ({ params, body }) => reply(params.id, body.note))
  route('POST', '/api/pitches/:id/coverage', 'staff', ({ params, body }) => cover(params.id, body))
  route('GET', '/api/coverage', 'staff', () => ({ rows: covered(), totals: totals() }))
  route('POST', '/api/public/stop/:token', 'anyone', ({ params, req }) => { limit('stop:' + req.socket.remoteAddress, 20); const j = get('SELECT * FROM journalists WHERE token=?', params.token); must(j, 'That link does not work', 404); run('UPDATE journalists SET optout=1 WHERE id=?', j.id); run('UPDATE pitches SET follow=NULL WHERE journalist=?', j.id); audit(j.name, 'opted out'); return { ok: true } })
  route('GET', '/api/public/newsroom', 'anyone', () => ({ agency: setting('agency'), stories: all('SELECT headline, body, embargo, created FROM stories WHERE embargo IS NULL OR embargo<=? ORDER BY created DESC LIMIT 20', today()) }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'follow_ups_due', description: 'Sent pitches ready for one follow up', inputSchema: object({}), run: () => pitches().filter((p) => p.followDue).map((p) => ({ journalist: p.name, outlet: p.outlet, story: p.headline, sent: p.sent })) },
    { name: 'coverage_report', description: 'Coverage with reach and tone', inputSchema: object({}), run: () => ({ totals: totals(), pieces: covered().map((c) => ({ title: c.title, outlet: c.outlet, date: c.date, reach: c.reach, tone: c.tone })) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pressroom Nine is running: http://localhost:${await build().listen()}`)
