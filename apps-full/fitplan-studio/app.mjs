// Fitplan Studio: a coach and clients. Readiness screen before any programme,
// sessions built from an exercise list, logged sets, adherence and progress.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, goal TEXT NOT NULL DEFAULT '', flags INTEGER, screened TEXT, cleared TEXT);
CREATE TABLE IF NOT EXISTS programmes(id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id), name TEXT NOT NULL, weeks INTEGER NOT NULL, start TEXT, stage TEXT NOT NULL DEFAULT 'writing', days TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS logs(id TEXT PRIMARY KEY, programme TEXT NOT NULL REFERENCES programmes(id), date TEXT NOT NULL, day INTEGER NOT NULL, effort INTEGER NOT NULL, note TEXT NOT NULL, sets TEXT NOT NULL, UNIQUE(programme, date, day));
`
export const QUESTIONS = ['A doctor has said you have a heart condition or high blood pressure', 'You feel chest pain at rest or when active', 'You lose balance from dizziness or have fainted in the past year', 'You have a bone or joint problem that exercise could worsen', 'You are pregnant or recently gave birth', 'You know of any other reason you should not exercise']
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fitplan-studio', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3078), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { studio: 'Northlight Strength' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['studio'] })
  const today = () => isoDay(now())

  const client = (c) => { const x = get('SELECT * FROM clients WHERE id=?', String(c)); must(x, 'Client not found', 404); return x }
  const programme = (p) => { const x = get('SELECT * FROM programmes WHERE id=?', String(p)); must(x, 'Programme not found', 404); return { ...x, days: JSON.parse(x.days) } }
  const logsOf = (p) => all('SELECT * FROM logs WHERE programme=? ORDER BY date DESC', p).map((l) => ({ ...l, sets: JSON.parse(l.sets) }))
  // Adherence compares sessions done with sessions that have come round so far.
  const progress = (p) => {
    const logs = logsOf(p.id)
    const elapsed = p.start ? Math.max(0, Math.min(p.weeks, Math.ceil((Math.round((new Date(today()) - new Date(p.start)) / 864e5) + 1) / 7))) : 0
    const best = {}
    for (const l of [...logs].reverse()) for (const s of l.sets) { const b = (best[s.exercise] ??= { first: s.kg, best: s.kg }); b.best = Math.max(b.best, s.kg) }
    return { sessions: logs.length, expected: elapsed * p.days.length, adherence: elapsed ? Math.min(100, Math.round(logs.length / (elapsed * p.days.length) * 100)) : null, best, lastEffort: logs[0]?.effort ?? null }
  }
  const needsClearance = (c) => c.flags > 0 && !c.cleared
  const shape = (c) => { const p = get("SELECT id FROM programmes WHERE client=? AND stage<>'completed' ORDER BY rowid DESC", c.id); const prog = p && programme(p.id); return { ...c, needsClearance: needsClearance(c), stage: prog?.stage === 'active' ? 'active' : prog ? 'writing' : 'assessed', programme: prog ? { id: prog.id, name: prog.name, ...progress(prog) } : null } }
  const clients = () => all('SELECT * FROM clients ORDER BY name').map(shape)
  const cleanDays = (days) => { must(Array.isArray(days) && days.length >= 1 && days.length <= 7, 'One to seven training days'); return days.map((d) => { must(Array.isArray(d.exercises) && d.exercises.length, 'Each day needs exercises'); return { name: str(d.name, 'Day name', 60), exercises: d.exercises.map((e) => ({ name: str(e.name, 'Exercise', 80), sets: int(e.sets, 'Sets', 1, 20), reps: int(e.reps, 'Reps', 1, 200) })) } }) }

  const write = (b) => tx(() => { const c = client(b.client); must(c.screened, 'They have not completed the health screen', 409); must(!needsClearance(c), 'Their screen raised a flag: record clearance first', 409); const pid = id(); run('INSERT INTO programmes(id,client,name,weeks,days) VALUES(?,?,?,?,?)', pid, c.id, str(b.name, 'Programme name', 80), int(b.weeks, 'Weeks', 1, 52), JSON.stringify(cleanDays(b.days))); return { id: pid } })
  const activate = (pid, user) => tx(() => { const p = programme(pid), c = client(p.client); must(p.stage === 'writing', 'Already started', 409); must(!needsClearance(c), 'Record clearance first', 409); run("UPDATE programmes SET stage='completed' WHERE client=? AND stage='active'", c.id); run("UPDATE programmes SET stage='active', start=? WHERE id=?", today(), p.id); notify(c.email, 'Your programme is ready', `/?me=${c.token}`); audit(user.name, `started ${p.name}`) })
  const finish = (pid) => { const p = programme(pid); must(p.stage === 'active', 'Not active', 409); run("UPDATE programmes SET stage='completed' WHERE id=?", p.id) }
  const screen = (c, b) => tx(() => { must(Array.isArray(b.answers) && b.answers.length === QUESTIONS.length, 'Answer every question'); const flags = b.answers.filter(Boolean).length; run('UPDATE clients SET flags=?, screened=?, cleared=NULL, goal=? WHERE id=?', flags, today(), text(b.goal, 500) || c.goal, c.id); if (flags) { run("UPDATE programmes SET stage='writing' WHERE client=? AND stage='active'", c.id); emit('screen.flagged', { client: c.name }) } })
  const log = (c, b) => tx(() => { const p = programme(b.programme); must(p.client === c.id, 'Not your programme', 404); must(p.stage === 'active', 'This programme is paused or finished', 409); const day = int(b.day, 'Day', 0, p.days.length - 1); must(!get('SELECT 1 FROM logs WHERE programme=? AND date=? AND day=?', p.id, today(), day), 'Already logged today', 409); must(Array.isArray(b.sets), 'Nothing to log'); const names = p.days[day].exercises.map((e) => e.name); const sets = b.sets.map((s) => { must(names.includes(s.exercise), 'Not in this session'); return { exercise: s.exercise, kg: Math.round(Number(s.kg || 0) * 10) / 10, reps: int(s.reps, 'Reps', 0, 500) } }).filter((s) => s.reps > 0); must(sets.length, 'Enter at least one set'); must(sets.every((s) => s.kg >= 0 && s.kg <= 1000), 'Check the weights'); run('INSERT INTO logs VALUES(?,?,?,?,?,?,?)', id(), p.id, today(), day, int(b.effort, 'Effort', 1, 10), text(b.note, 500), JSON.stringify(sets)) })

  route('GET', '/api/studio', 'staff', () => ({ today: today(), clients: clients(), questions: QUESTIONS }))
  route('GET', '/api/clients/:id', 'staff', ({ params }) => { const c = client(params.id); return { ...shape(c), programmes: all('SELECT id FROM programmes WHERE client=? ORDER BY rowid DESC', c.id).map((x) => { const p = programme(x.id); return { ...p, progress: progress(p), logs: logsOf(p.id).slice(0, 10) } }) } })
  route('POST', '/api/clients', 'staff', ({ body }) => { const to = email(body.email); must(!get('SELECT 1 FROM clients WHERE email=?', to), 'Already a client', 409); const cid = id(), token = id() + id(); run('INSERT INTO clients(id,token,name,email,goal) VALUES(?,?,?,?,?)', cid, token, str(body.name, 'Name', 80), to, text(body.goal, 500)); notify(to, 'Before we start', `/?me=${token}`); return { id: cid } })
  route('POST', '/api/clients/:id/clearance', 'staff', ({ params, body, user }) => { const c = client(params.id); must(needsClearance(c), 'No clearance needed', 409); run('UPDATE clients SET cleared=? WHERE id=?', `${str(body.from, 'Cleared by whom', 120)} · recorded by ${user.name} ${today()}`, c.id); audit(user.name, `recorded clearance for ${c.name}`) })
  route('POST', '/api/programmes', 'staff', ({ body }) => write(body))
  route('POST', '/api/programmes/:id/start', 'staff', ({ params, user }) => activate(params.id, user))
  route('POST', '/api/programmes/:id/finish', 'staff', ({ params }) => finish(params.id))

  const byToken = (t) => { const c = get('SELECT * FROM clients WHERE token=?', t); must(c, 'That link does not work', 404); return c }
  const mine = (c) => { const p = get("SELECT id FROM programmes WHERE client=? AND stage='active'", c.id); const prog = p && programme(p.id); return { studio: setting('studio'), today: today(), name: c.name, goal: c.goal, screened: c.screened, waiting: needsClearance(c), questions: QUESTIONS, programme: prog ? { id: prog.id, name: prog.name, weeks: prog.weeks, days: prog.days, progress: progress(prog), doneToday: all('SELECT day FROM logs WHERE programme=? AND date=?', prog.id, today()).map((x) => x.day) } : null } }
  route('GET', '/api/public/me/:token', 'anyone', ({ params }) => mine(byToken(params.token)))
  route('POST', '/api/public/me/:token', 'anyone', ({ params, body, req }) => { limit('me:' + req.socket.remoteAddress, 40); const c = byToken(params.token); if (body.answers) screen(c, body); else log(c, body); return mine(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'clients', description: 'Clients with stage and adherence', inputSchema: object({}), run: () => clients().map((c) => ({ name: c.name, stage: c.stage, needsClearance: c.needsClearance, adherence: c.programme?.adherence ?? null, sessions: c.programme?.sessions ?? 0 })) },
    { name: 'slipping', description: 'Active clients under 60% adherence', inputSchema: object({}), run: () => clients().filter((c) => c.stage === 'active' && c.programme.adherence < 60).map((c) => ({ name: c.name, adherence: c.programme.adherence })) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fitplan Studio is running: http://localhost:${await build().listen()}`)
