// Fieldsnap: site photos with the job attached. Each job has its shot list,
// photos are shrunk on the phone and filed against the job with a caption, the
// job cannot be filed until the required shots are in, and the client gets a
// private gallery.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, client TEXT NOT NULL DEFAULT '', shots TEXT NOT NULL, filed TEXT, date TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id), shot TEXT NOT NULL, caption TEXT NOT NULL, data TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL, private_ INTEGER NOT NULL DEFAULT 0);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'fieldsnap', maxBody: 800_000, dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3228), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Fieldsnap', shots: 'Before, During, After' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting } = common(app, { editable: ['company', 'shots'] })
  const today = () => isoDay(now())
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const view = (j, pictures) => { const shots = JSON.parse(j.shots); const have = new Set(all('SELECT DISTINCT shot FROM photos WHERE job=?', j.id).map((p) => p.shot)); const n = get('SELECT COUNT(*) n FROM photos WHERE job=?', j.id).n; return { ...j, shots, missing: shots.filter((s) => !have.has(s)), count: n, stage: j.filed ? 'filed' : n ? 'captured' : 'open', photos: pictures ? all('SELECT * FROM photos WHERE job=? ORDER BY rowid', j.id) : undefined } }
  const jobs = () => all('SELECT * FROM jobs ORDER BY filed IS NOT NULL, rowid DESC').map((j) => view(j))
  const add = (b) => { const shots = String(b.shots || setting('shots')).split(',').map((s) => s.trim()).filter(Boolean); must(shots.length >= 1 && shots.length <= 12, 'One to twelve shots'); const i = id(); run('INSERT INTO jobs(id,token,name,address,client,shots,date) VALUES(?,?,?,?,?,?,?)', i, id() + id(), str(b.name, 'Job', 80), str(b.address, 'Address', 120), text(b.client, 60), JSON.stringify(shots.map((s) => str(s, 'Shot', 40))), today()); return { id: i } }
  // Photos arrive already shrunk by the phone; the size is checked again here.
  const snap = (jid, b, who) => tx(() => { const j = job(jid); must(!j.filed, 'The job is filed', 409); must(JSON.parse(j.shots).includes(b.shot) || b.shot === 'Extra', 'Which shot is this?'); const data = String(b.data ?? ''); must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data), 'That is not a picture'); must(data.length < 700000, 'Picture too big', 413); must(get('SELECT COUNT(*) n FROM photos WHERE job=?', j.id).n < 80, 'Eighty photos a job', 409); run('INSERT INTO photos(id,job,shot,caption,data,who,at,private_) VALUES(?,?,?,?,?,?,?,?)', id(), j.id, b.shot, text(b.caption, 200), data, who, now().toISOString(), b.private ? 1 : 0) })
  const file = (jid, user) => tx(() => { const j = job(jid), v = view(j); must(!j.filed, 'Already filed', 409); must(!v.missing.length, `Still needed: ${v.missing.join(', ')}`, 409); run('UPDATE jobs SET filed=? WHERE id=?', today(), j.id); audit(user.name, `filed ${j.name}`); emit('job.filed', { job: j.name, photos: v.count }) })

  route('GET', '/api/site', 'staff', () => ({ company: setting('company'), defaultShots: setting('shots'), jobs: jobs() }))
  route('GET', '/api/jobs/:id', 'staff', ({ params }) => view(job(params.id), true))
  route('POST', '/api/jobs', 'staff', ({ body }) => add(body))
  route('POST', '/api/jobs/:id/photos', 'staff', ({ params, body, user }) => snap(params.id, body, user.name))
  route('POST', '/api/jobs/:id/file', 'staff', ({ params, user }) => file(params.id, user))
  route('POST', '/api/jobs/:id/reopen', 'owner', ({ params, user }) => { const j = job(params.id); run('UPDATE jobs SET filed=NULL WHERE id=?', j.id); audit(user.name, `reopened ${j.name}`) })
  route('DELETE', '/api/photos/:id', 'staff', ({ params, user }) => { const p = get('SELECT p.*, j.filed FROM photos p JOIN jobs j ON j.id=p.job WHERE p.id=?', params.id); must(p, 'Not found', 404); must(!p.filed, 'The job is filed', 409); run('DELETE FROM photos WHERE id=?', p.id); audit(user.name, 'deleted a photo') })
  // The client sees a filed job only, without the photos marked internal.
  route('GET', '/api/public/gallery/:token', 'anyone', ({ params, req }) => { limit('snap:' + req.socket.remoteAddress, 60); const j = get('SELECT * FROM jobs WHERE token=?', params.token); must(j && j.filed, 'Not ready yet', 404); return { company: setting('company'), name: j.name, address: j.address, filed: j.filed, photos: all('SELECT shot, caption, data, at FROM photos WHERE job=? AND private_=0 ORDER BY rowid', j.id) } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'open_jobs', description: 'Jobs not yet filed and the shots they still need', inputSchema: object({}), run: () => jobs().filter((j) => !j.filed).map(({ name, address, count, missing }) => ({ job: name, address, photos: count, still_needed: missing })) },
    { name: 'create_job', description: 'Create a job with the usual shot list', inputSchema: object({ name: { type: 'string' }, address: { type: 'string' } }, ['name', 'address']), run: (a) => add(a) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Fieldsnap is running: http://localhost:${await build().listen()}`)
