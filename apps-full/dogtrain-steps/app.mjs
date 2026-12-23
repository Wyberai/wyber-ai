// Dogtrain Steps: small wins with your pup. Dogs, skills broken into steps,
// short sessions scored out of ten, a step moving on after two good sessions in
// a row, and a skill marked solid when the last step holds.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS dogs(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, born TEXT NOT NULL DEFAULT '', treats TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS skills(id TEXT PRIMARY KEY, dog TEXT NOT NULL REFERENCES dogs(id) ON DELETE CASCADE, name TEXT NOT NULL, steps TEXT NOT NULL, step INTEGER NOT NULL DEFAULT 0, solid TEXT, UNIQUE(dog, name));
CREATE TABLE IF NOT EXISTS sessions_(id TEXT PRIMARY KEY, skill TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE, step INTEGER NOT NULL, date TEXT NOT NULL, wins INTEGER NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL);
`
export const LIBRARY = {
  Sit: ['Lure into a sit', 'Sit on the word', 'Sit with no treat in hand', 'Sit with distractions'],
  Recall: ['Come across a room', 'Come in the garden', 'Come on a long line', 'Come away from another dog'],
  'Loose lead': ['Five steps indoors', 'To the gate', 'Down a quiet street', 'Past people and dogs'],
  Settle: ['Lie on the mat', 'Stay while you sit', 'Stay while you move about', 'Settle in a cafe'],
  'Leave it': ['Leave a closed hand', 'Leave food on the floor', 'Leave it while walking', 'Leave it off lead'],
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'dogtrain-steps', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3252), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { home: 'Dogtrain Steps' }) })
  const { route, all, get, run, tx, audit, now } = app
  common(app, { editable: ['home'] })
  const today = () => isoDay(now())
  const view = (s) => { const steps = JSON.parse(s.steps); const log = all('SELECT * FROM sessions_ WHERE skill=? ORDER BY rowid DESC LIMIT 12', s.id); const n = get('SELECT COUNT(*) n FROM sessions_ WHERE skill=?', s.id).n; return { ...s, steps, log, sessions: n, stage: s.solid ? 'solid' : n ? 'practising' : 'introducing' } }
  const dogs = () => all('SELECT * FROM dogs ORDER BY name').map((d) => ({ ...d, skills: all('SELECT * FROM skills WHERE dog=? ORDER BY rowid', d.id).map(view) }))
  // Days in a row with at least one session, counting back from today or yesterday.
  const streak = () => { const days = new Set(all('SELECT DISTINCT date FROM sessions_').map((r) => r.date)); let d = days.has(today()) ? today() : addDays(today(), -1); let n = 0; while (days.has(d)) { n++; d = addDays(d, -1) } return n }
  const skill = (sid) => { const s = get('SELECT * FROM skills WHERE id=?', String(sid)); must(s, 'Skill not found', 404); return s }
  const addSkill = (did, b) => { must(get('SELECT 1 FROM dogs WHERE id=?', String(did)), 'Dog not found', 404); const name = str(b.name, 'Skill', 40); const steps = LIBRARY[name] ?? text(b.steps, 800).split('\n').map((x) => x.trim().slice(0, 80)).filter(Boolean); must(steps.length >= 1 && steps.length <= 12, 'Give between 1 and 12 steps, one a line'); must(!get('SELECT 1 FROM skills WHERE dog=? AND name=?', did, name), 'Already learning that', 409); run('INSERT INTO skills(id,dog,name,steps) VALUES(?,?,?,?)', id(), did, name, JSON.stringify(steps)) }
  // Eight or more out of ten twice running moves on; two sessions under four
  // running goes back a step.
  const session = (sid, b, who) => tx(() => { const s = skill(sid); const steps = JSON.parse(s.steps); const wins = int(b.wins, 'Wins out of ten', 0, 10); run('INSERT INTO sessions_ VALUES(?,?,?,?,?,?,?)', id(), s.id, s.step, today(), wins, text(b.note, 150), who); const last = all('SELECT wins, step FROM sessions_ WHERE skill=? ORDER BY rowid DESC LIMIT 2', s.id); let moved = ''; if (last.length === 2 && last.every((x) => x.step === s.step)) { if (last.every((x) => x.wins >= 8)) { if (s.step + 1 < steps.length) { run('UPDATE skills SET step=step+1 WHERE id=?', s.id); moved = 'up' } else if (!s.solid) { run('UPDATE skills SET solid=? WHERE id=?', today(), s.id); moved = 'solid' } } else if (last.every((x) => x.wins < 4) && s.step > 0) { run('UPDATE skills SET step=step-1, solid=NULL WHERE id=?', s.id); moved = 'back' } } return { moved } })

  route('GET', '/api/kennel', 'staff', () => ({ today: today(), library: Object.keys(LIBRARY), dogs: dogs(), streak: streak() }))
  route('POST', '/api/dogs', 'staff', ({ body }) => { const name = str(body.name, 'Name', 30); must(!get('SELECT 1 FROM dogs WHERE name=?', name), 'Already there', 409); run('INSERT INTO dogs VALUES(?,?,?,?)', id(), name, text(body.born, 10), text(body.treats, 80)) })
  route('POST', '/api/dogs/:id/skills', 'staff', ({ params, body }) => addSkill(params.id, body))
  route('POST', '/api/skills/:id/session', 'staff', ({ params, body, user }) => session(params.id, body, user.name))
  route('DELETE', '/api/skills/:id', 'staff', ({ params, user }) => { const s = skill(params.id); run('DELETE FROM skills WHERE id=?', s.id); audit(user.name, `dropped ${s.name}`) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'training_progress', description: 'Each dog’s skills, current step and recent scores', inputSchema: object({}), run: () => dogs().map((d) => ({ dog: d.name, skills: d.skills.map((s) => ({ skill: s.name, stage: s.stage, step: s.steps[s.step], recent_wins: s.log.slice(0, 3).map((x) => x.wins) })) })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Dogtrain Steps is running: http://localhost:${await build().listen()}`)
