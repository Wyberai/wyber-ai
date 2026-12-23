// Proofpoint Press: artwork approvals. Numbered versions, pins on the artwork,
// approval of one exact version by name, and a lock once approved.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS proofs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, job TEXT NOT NULL, client TEXT NOT NULL, email TEXT NOT NULL, due TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'uploaded', approved INTEGER, signed TEXT, signed_at INTEGER);
CREATE TABLE IF NOT EXISTS versions(proof TEXT NOT NULL REFERENCES proofs(id), v INTEGER NOT NULL, data TEXT NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY(proof, v));
CREATE TABLE IF NOT EXISTS pins(id TEXT PRIMARY KEY, proof TEXT NOT NULL, v INTEGER NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, body TEXT NOT NULL, who TEXT NOT NULL, done TEXT);
`
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'proofpoint-press', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3091), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { shop: 'Inkwell Print Works' }) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['shop'] })
  const today = () => isoDay(now())

  const proof = (p) => { const x = get('SELECT * FROM proofs WHERE id=?', String(p)); must(x, 'Proof not found', 404); return x }
  const latest = (p) => get('SELECT MAX(v) n FROM versions WHERE proof=?', p.id).n ?? 0
  const openPins = (p) => get('SELECT COUNT(*) n FROM pins WHERE proof=? AND v=? AND done IS NULL', p.id, latest(p)).n
  const shape = (p) => ({ ...p, version: latest(p), open: openPins(p), late: p.stage !== 'approved' && p.due < today() })
  const detail = (p) => ({ ...shape(p), versions: all('SELECT v, note, who, date, data FROM versions WHERE proof=? ORDER BY v DESC', p.id), pins: all('SELECT * FROM pins WHERE proof=? ORDER BY v DESC, rowid', p.id) })
  const list = () => all('SELECT * FROM proofs ORDER BY due').map(shape)

  const send = (p) => notify(p.email, `Proof to check: ${p.job}`, `/?proof=${p.token}`)
  // A new version after changes; nothing replaces an approved one.
  const upload = (pid, b, user) => tx(() => {
    const p = proof(pid); must(p.stage !== 'approved', 'It is approved: start a new proof for changes', 409)
    const data = String(b.data ?? ''); must(/^data:image\/(jpeg|png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(data), 'Choose a JPEG or PNG'); must(data.length < 185000, 'Preview is too large')
    const v = latest(p) + 1
    run('INSERT INTO versions VALUES(?,?,?,?,?,?)', p.id, v, data, text(b.note, 300), user.name, today())
    run("UPDATE proofs SET stage='uploaded' WHERE id=?", p.id); send(p); audit(user.name, `uploaded v${v} of ${p.job}`)
  })
  const pin = (p, v, b, who) => tx(() => { must(p.stage !== 'approved', 'This proof is approved and locked', 409); must(v === latest(p), 'A newer version is available: reload', 409); run('INSERT INTO pins(id,proof,v,x,y,body,who) VALUES(?,?,?,?,?,?,?)', id(), p.id, v, int(b.x, 'Position', 0, 1000), int(b.y, 'Position', 0, 1000), str(b.body, 'Comment', 500), who); run("UPDATE proofs SET stage='commented' WHERE id=?", p.id) })
  const approve = (p, b) => tx(() => { must(p.stage !== 'approved', 'Already approved', 409); must(b.version === latest(p) && latest(p) > 0, 'A newer version is available: reload', 409); must(!openPins(p), 'There are open comments on this version', 409); must(b.checked === true, 'Confirm you have checked spelling, colour and sizes'); run("UPDATE proofs SET stage='approved', approved=?, signed=?, signed_at=? WHERE id=?", b.version, str(b.name, 'Your full name', 120), now().getTime(), p.id); emit('proof.approved', { job: p.job, version: b.version }) })

  route('GET', '/api/proofs', 'staff', () => ({ today: today(), proofs: list() }))
  route('GET', '/api/proofs/:id', 'staff', ({ params }) => detail(proof(params.id)))
  route('POST', '/api/proofs', 'staff', ({ body }) => { const pid = id(); run('INSERT INTO proofs(id,token,job,client,email,due) VALUES(?,?,?,?,?,?)', pid, id() + id(), str(body.job, 'Job', 120), str(body.client, 'Client', 120), email(body.email), day(body.due)); return { id: pid } })
  route('POST', '/api/proofs/:id/versions', 'staff', ({ params, body, user }) => upload(params.id, body, user))
  route('POST', '/api/proofs/:id/resolve', 'staff', ({ params, body, user }) => tx(() => { const p = proof(params.id); const r = run('UPDATE pins SET done=? WHERE id=? AND proof=? AND done IS NULL', `${user.name}: ${str(body.how, 'What was done', 200)}`, String(body.pin), p.id); must(r.changes, 'Already resolved', 409); run("UPDATE proofs SET stage='revising' WHERE id=?", p.id) }))

  const byToken = (t) => { const p = get('SELECT * FROM proofs WHERE token=?', t); must(p, 'That link does not work', 404); return p }
  const view = (p) => { const v = latest(p); const ver = get('SELECT v, note, date, data FROM versions WHERE proof=? AND v=?', p.id, v); return { shop: setting('shop'), job: p.job, client: p.client, due: p.due, stage: p.stage, signed: p.signed, approved: p.approved, version: ver ?? null, open: openPins(p), pins: all('SELECT x, y, body, who, done FROM pins WHERE proof=? AND v=? ORDER BY rowid', p.id, v) } }
  route('GET', '/api/public/proof/:token', 'anyone', ({ params }) => view(byToken(params.token)))
  route('POST', '/api/public/proof/:token', 'anyone', ({ params, body, req }) => { limit('proof:' + req.socket.remoteAddress, 60); const p = byToken(params.token); if (body.action === 'approve') approve(p, body); else pin(p, body.version, body, p.client); return view(byToken(params.token)) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'proofs', description: 'Proofs with stage, version, open comments and due date', inputSchema: object({}), run: () => list().map((p) => ({ job: p.job, client: p.client, stage: p.stage, version: p.version, openComments: p.open, due: p.due, late: p.late })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Proofpoint Press is running: http://localhost:${await build().listen()}`)
