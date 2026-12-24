// Kindness Loop: small good deeds tracked. A team's deeds from idea to done, a
// gentle prompt for the day, thank-yous that are only confirmed by the person
// thanked, and a loop that lengthens as kindness is passed on.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS deeds(id TEXT PRIMARY KEY, person TEXT NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, state TEXT NOT NULL, plan TEXT, done TEXT, shared INTEGER NOT NULL DEFAULT 0, token TEXT UNIQUE NOT NULL, thanks TEXT NOT NULL DEFAULT '', parent TEXT, created INTEGER NOT NULL);
`
export const PROMPTS = ['Thank someone for a thing they think went unnoticed.', 'Make a colleague a drink without being asked.', 'Send a message to someone you have not spoken to in months.', 'Let someone go ahead of you.', 'Leave a kind note where it will be found.', 'Offer an hour to a neighbour who could use it.', 'Praise someone to their manager.', 'Pick up litter outside one door that is not yours.', 'Give something useful you no longer need.', 'Ask how someone is, and wait for the real answer.', 'Teach someone a shortcut you know.', 'Invite the quiet one in.']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'kindness-loop', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3298), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { team: 'Kindness Loop' }) })
  const { route, all, get, run, tx, now, limit } = app
  const { setting } = common(app, { editable: ['team'], onRemove: (pid) => { run('DELETE FROM deeds WHERE person=? AND (shared=0 OR state<>?)', pid, 'done') } })
  const today = () => isoDay(now())
  const prompt = () => PROMPTS[Math.floor(Date.parse(today()) / 86400000) % PROMPTS.length]
  const length = (d) => { let n = 1, p = d.parent; const seen = new Set([d.id]); while (p && !seen.has(p)) { seen.add(p); const x = get('SELECT id, parent FROM deeds WHERE id=?', p); if (!x) break; n++; p = x.parent } return n }
  const view = (d) => ({ ...d, stage: d.state, links: length(d) })
  const home = (pid) => { const mine = all('SELECT * FROM deeds WHERE person=? ORDER BY created DESC, rowid DESC', pid).map(view); const done = new Set(mine.filter((d) => d.state === 'done').map((d) => d.done)); let w = today(), weeks = 0; const inWeek = (end) => [...done].some((x) => x > addDays(end, -7) && x <= end); while (inWeek(w)) { weeks++; w = addDays(w, -7) } return { today: today(), prompt: prompt(), mine, weeks, thanked: mine.filter((d) => d.thanks).length } }
  // The wall shows only what people chose to share, and never who it was for.
  const wall = () => all("SELECT d.*, u.name FROM deeds d LEFT JOIN users u ON u.id=d.person WHERE d.shared=1 AND d.state='done' ORDER BY d.done DESC, d.created DESC LIMIT 40").map((d) => ({ id: d.id, what: d.what, by: d.name ?? 'A former teammate', done: d.done, thanked: !!d.thanks, links: length(d) }))
  const add = (b, pid) => { const state = b.state === 'done' ? 'done' : b.state === 'planned' ? 'planned' : 'idea'; const plan = state === 'planned' ? day(b.plan) : null; let parent = null; if (b.parent) { parent = get("SELECT id FROM deeds WHERE id=? AND shared=1 AND state='done'", String(b.parent))?.id; must(parent, 'That deed is not on the wall', 404) } const did = id(); run('INSERT INTO deeds(id,person,who,what,state,plan,done,shared,token,parent,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)', did, pid, text(b.who, 60), str(b.what, 'The deed', 200), state, plan, state === 'done' ? today() : null, b.shared ? 1 : 0, id() + id(), parent, now().getTime()); return { id: did } }
  const move = (did, b, pid) => tx(() => { const d = get('SELECT * FROM deeds WHERE id=? AND person=?', String(did), pid); must(d, 'Deed not found', 404); if (b.what === 'share') return run('UPDATE deeds SET shared=? WHERE id=?', d.shared ? 0 : 1, d.id) && undefined; must(d.state !== 'done', 'Already done', 409); if (b.what === 'done') return run("UPDATE deeds SET state='done', done=? WHERE id=?", today(), d.id) && undefined; must(b.what === 'plan', 'Unknown action'); const date = day(b.plan); must(date >= today(), 'Pick today or later'); run("UPDATE deeds SET state='planned', plan=? WHERE id=?", date, d.id) })

  route('GET', '/api/home', 'staff', ({ user }) => ({ ...home(user.id), wall: wall() }))
  route('POST', '/api/deeds', 'staff', ({ body, user }) => add(body, user.id))
  route('POST', '/api/deeds/:id', 'staff', ({ params, body, user }) => move(params.id, body, user.id))
  route('DELETE', '/api/deeds/:id', 'staff', ({ params, user }) => { must(run('DELETE FROM deeds WHERE id=? AND person=?', params.id, user.id).changes, 'Not found', 404) })
  const card = (token) => { const d = get("SELECT d.*, u.name FROM deeds d LEFT JOIN users u ON u.id=d.person WHERE d.token=? AND d.state='done'", token); must(d, 'Not found', 404); return d }
  route('GET', '/api/public/card/:token', 'anyone', ({ params, req }) => { limit('c:' + req.socket.remoteAddress, 60); const d = card(params.token); return { team: setting('team'), what: d.what, from: d.name, who: d.who, date: d.done, thanks: d.thanks, prompt: prompt() } })
  route('POST', '/api/public/card/:token', 'anyone', ({ params, body, req }) => { limit('ct:' + req.socket.remoteAddress, 10); const d = card(params.token); must(!d.thanks, 'Already said', 409); run('UPDATE deeds SET thanks=? WHERE id=?', str(body.thanks, 'Your words', 200), d.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'").id
  tools.push(
    { name: 'kindness_today', description: 'Today’s prompt and the owner’s planned deeds', inputSchema: object({}), run: () => { const d = home(owner()); return { prompt: d.prompt, weeks_running: d.weeks, planned: d.mine.filter((x) => x.state === 'planned').map((x) => ({ what: x.what, who: x.who, on: x.plan })) } } },
    { name: 'note_kindness_idea', description: 'Save an idea for a kind deed for the owner', inputSchema: object({ what: { type: 'string' }, who: { type: 'string' } }, ['what']), run: (a) => add({ what: a.what, who: a.who }, owner()) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Kindness Loop is running: http://localhost:${await build().listen()}`)
