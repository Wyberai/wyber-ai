// Thankful Three: three good things nightly. Private entries that stay a draft
// until all three are written, a gentle run of days, an old good thing brought
// back, the people who keep turning up, and your own export.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS nights(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, things TEXT NOT NULL, who TEXT NOT NULL DEFAULT '', kept INTEGER NOT NULL DEFAULT 0, UNIQUE(person, date));
`
const PROMPTS = ['Something small that went right', 'Someone who made it easier', 'Something you saw or tasted', 'A thing your body let you do', 'Something you finished', 'A moment you would not mind again', 'Something you are glad you did not do', 'A sound you liked']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'thankful-three', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3227), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Thankful Three' }) })
  const { route, all, get, run, now } = app
  common(app, { editable: ['home'], onRemove: (pid) => run('DELETE FROM nights WHERE person=?', pid) })
  const today = () => isoDay(now())
  const view = (n) => { const things = JSON.parse(n.things); return { id: n.id, date: n.date, things, who: n.who, stage: n.kept ? 'kept' : things.filter(Boolean).length === 3 ? 'written' : 'draft' } }
  const mine = (pid) => all('SELECT * FROM nights WHERE person=? ORDER BY date DESC', pid).map(view)
  const save = (pid, b) => { const date = b.date ? day(b.date) : today(); must(date <= today() && date >= addDays(today(), -1), 'Only tonight or last night'); const things = [0, 1, 2].map((i) => text((b.things ?? [])[i], 280)); must(things.some(Boolean), 'Write at least one'); run("INSERT INTO nights(id,person,date,things,who) VALUES(?,?,?,?,?) ON CONFLICT(person,date) DO UPDATE SET things=excluded.things, who=excluded.who", id(), pid, date, JSON.stringify(things), text(b.who, 100)) }
  const one = (pid, nid) => { const n = get('SELECT * FROM nights WHERE id=? AND person=?', String(nid), pid); must(n, 'Not found', 404); return n }
  const overview = (pid) => { const list = mine(pid); const full = new Set(list.filter((n) => n.stage !== 'draft').map((n) => n.date)); let streak = 0; for (let d = full.has(today()) ? today() : addDays(today(), -1); full.has(d); d = addDays(d, -1)) streak++; const counts = {}; for (const n of list) for (const name of n.who.split(',').map((s) => s.trim()).filter(Boolean)) counts[name] = (counts[name] || 0) + 1; const old = list.filter((n) => n.date <= addDays(today(), -14)); const pool = old.filter((n) => n.stage === 'kept').length ? old.filter((n) => n.stage === 'kept') : old; const seed = Math.floor(Date.parse(today()) / 864e5); return { today: today(), prompts: [0, 1, 2].map((i) => PROMPTS[(seed + i * 3) % PROMPTS.length]), tonight: list.find((n) => n.date === today()) ?? null, streak, total: list.length, lookBack: pool.length ? pool[seed % pool.length] : null, people: Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 5), nights: list.slice(0, 40) } }

  route('GET', '/api/journal', 'staff', ({ user }) => overview(user.id))
  route('POST', '/api/nights', 'staff', ({ user, body }) => save(user.id, body))
  route('POST', '/api/nights/:id/keep', 'staff', ({ user, params }) => { const n = one(user.id, params.id); must(view(n).stage !== 'draft', 'Write all three first', 409); run('UPDATE nights SET kept=1-kept WHERE id=?', n.id) })
  route('DELETE', '/api/nights/:id', 'staff', ({ user, params }) => { run('DELETE FROM nights WHERE id=?', one(user.id, params.id).id) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'first', 'second', 'third', 'with', 'kept'], ...mine(user.id).reverse().map((n) => [n.date, ...n.things, n.who, n.stage === 'kept' ? 'yes' : ''])] }))

  // The assistant sees the owner's words only, never anyone else's journal.
  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'recent_good_things', description: 'The account owner’s recent good things', inputSchema: object({}), run: () => mine(owner()).slice(0, 7).map(({ date, things, who }) => ({ date, things: things.filter(Boolean), with: who })) },
    { name: 'write_good_things', description: 'Write tonight’s good things for the account owner', inputSchema: object({ things: { type: 'array', items: { type: 'string' } } }, ['things']), run: (a) => { save(owner(), a); return { saved: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Thankful Three is running: http://localhost:${await build().listen()}`)
