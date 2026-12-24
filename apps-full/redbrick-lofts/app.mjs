// Redbrick Lofts: attics that earn their keep. Head height checked against the
// rafters first, an honest no when it will not work, a fixed price with optional
// extras, then staged payments against work actually done.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, type TEXT NOT NULL, guess INTEGER NOT NULL, height INTEGER, pitch INTEGER, survey TEXT, state TEXT NOT NULL DEFAULT 'survey', notes TEXT NOT NULL DEFAULT '', price INTEGER, start TEXT, signature TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS extras(id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, name TEXT NOT NULL, price INTEGER NOT NULL, state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stages(job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, seq INTEGER NOT NULL, name TEXT NOT NULL, percent INTEGER NOT NULL, done TEXT, note TEXT NOT NULL DEFAULT '', paid TEXT, PRIMARY KEY(job, seq));
`
export const TYPES = ['Storage boarding', 'Roof light room', 'Rear dormer', 'Hip to gable', 'Mansard']
export const EXTRAS = ['Ensuite add-on', 'Stairs design', 'Insulation upgrade']
const PLAN = [['Deposit', 10], ['Floor and steels in', 30], ['Roof work weathertight', 30], ['Stairs and second fix', 20], ['Building control sign off', 10]]
// Height in centimetres from joist to ridge that each type needs to start from.
const NEED = { 'Storage boarding': 120, 'Roof light room': 230, 'Rear dormer': 215, 'Hip to gable': 220, 'Mansard': 180 }
export const verdict = (type, height, pitch) => height < NEED[type] ? { fits: false, why: `${type} needs about ${NEED[type]} cm at the ridge; you have ${height} cm.` } : type === 'Roof light room' && pitch < 30 ? { fits: false, why: 'A roof light room needs a pitch of 30 degrees or more. A dormer may work.' } : { fits: true, why: 'Worth drawing up.' }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'redbrick-lofts', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3359), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Redbrick Lofts', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const extras = (j) => all('SELECT id, name, price, state FROM extras WHERE job=? ORDER BY rowid', j.id)
  const stages = (j) => all('SELECT seq, name, percent, done, note, paid FROM stages WHERE job=? ORDER BY seq', j.id)
  const total = (j) => (j.price ?? 0) + extras(j).filter((e) => e.state === 'yes').reduce((n, e) => n + e.price, 0)
  // Each stage is its share of the fixed price; agreed extras fall due with the last one.
  const staged = (j) => { const list = stages(j); let used = 0; return list.map((s, i) => { const amount = i === list.length - 1 ? total(j) - used : Math.round(j.price * s.percent / 100); used += amount; return { ...s, amount } }) }
  const enquire = (b) => tx(() => { must(TYPES.includes(b.type), 'What sort of loft?'); const height = int(b.height, 'Height in centimetres', 50, 500); const token = id() + id(), mail = email(b.email); run('INSERT INTO jobs(id,token,name,email,phone,address,type,guess,at) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.type, height, now().getTime()); notify(mail, 'Survey request received', `Your page: /?job=${token}`); emit('survey.asked', { type: b.type }); return { token, likely: verdict(b.type, height, 45) } })
  const move = (jid, b, user) => tx(() => {
    const j = job(jid)
    must(!['done', 'declined', 'unsuitable'].includes(j.state) || b.what === 'survey' && j.state === 'unsuitable', 'This job is closed', 409)
    if (b.what === 'book') { must(j.state === 'survey', 'Already surveyed', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run('UPDATE jobs SET survey=? WHERE id=?', date, j.id); notify(j.email, `Survey on ${date}`, 'Please clear a way to the hatch.') }
    else if (b.what === 'survey') { must(['survey', 'unsuitable', 'quoting'].includes(j.state), 'Already quoted', 409); const height = int(b.height, 'Ridge height', 50, 500), pitch = int(b.pitch, 'Pitch', 5, 70); const v = verdict(j.type, height, pitch); run('UPDATE jobs SET height=?, pitch=?, state=?, notes=? WHERE id=?', height, pitch, v.fits ? 'quoting' : 'unsuitable', v.why, j.id); if (!v.fits) notify(j.email, 'We do not think it will work', v.why) }
    else if (b.what === 'quote') { must(['quoting', 'quoted'].includes(j.state), 'Survey first', 409); const price = int(b.price, 'Fixed price', 100, 1e9); run("UPDATE jobs SET price=?, state='quoted' WHERE id=?", price, j.id); run('DELETE FROM extras WHERE job=?', j.id); for (const e of Array.isArray(b.extras) ? b.extras : []) { must(EXTRAS.includes(e.name), 'Unknown extra'); run("INSERT INTO extras VALUES(?,?,?,?,'offered')", id(), j.id, e.name, int(e.price, 'Extra price', 1, 1e8)) } notify(j.email, 'Your fixed price', 'Drawings and price are on your page.') }
    else if (b.what === 'start') { must(j.state === 'accepted', 'Not accepted yet', 409); must(stages(j)[0].paid, 'Deposit first', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run("UPDATE jobs SET state='building', start=? WHERE id=?", date, j.id) }
    else if (b.what === 'stage') { must(j.state === 'building', 'Not on site', 409); const next = stages(j).find((s) => !s.done); must(next, 'All done', 409); const before = stages(j).find((s) => s.seq === next.seq - 1); must(!before || before.paid, `${before?.name} is not paid`, 409); run('UPDATE stages SET done=?, note=? WHERE job=? AND seq=?', today(), str(b.note, 'What was done', 300), j.id, next.seq); notify(j.email, `${next.name}: done`, 'Payment for this stage is now due.') }
    else if (b.what === 'paid') { const due = stages(j).find((s) => s.done && !s.paid); must(due, 'Nothing due', 409); run('UPDATE stages SET paid=? WHERE job=? AND seq=?', today(), j.id, due.seq); if (due.seq === PLAN.length - 1) run("UPDATE jobs SET state='done' WHERE id=?", j.id) }
    else { must(b.what === 'extra', 'Unknown action'); must(['accepted', 'building'].includes(j.state), 'Add it to the quote instead', 409); must(!stages(j)[PLAN.length - 1].done, 'Signed off', 409); run("INSERT INTO extras VALUES(?,?,?,?,'offered')", id(), j.id, str(b.name, 'Extra', 100), int(b.price, 'Price', 1, 1e8)); notify(j.email, 'A change to approve', 'Nothing is done until you say yes.') }
    audit(user.name, `${b.what} ${j.address}`)
  })
  const own = (token) => { const j = get('SELECT * FROM jobs WHERE token=?', token); must(j, 'Not found', 404); return j }
  const theirs = (j) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), name: j.name, type: j.type, address: j.address, state: j.state, survey: j.survey, height: j.height, notes: j.notes, price: j.price, total: total(j), start: j.start, extras: extras(j), stages: j.state === 'quoted' || j.price === null ? [] : staged(j) })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), types: TYPES, extras: EXTRAS, need: NEED }))
  route('POST', '/api/public/jobs', 'anyone', ({ body, req }) => { limit('j:' + req.socket.remoteAddress, 20); return enquire(body) })
  route('GET', '/api/public/job/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const j = own(params.token); tx(() => {
    if (body.what === 'extra') { must(['quoted', 'accepted', 'building'].includes(j.state), 'Closed', 409); must(run("UPDATE extras SET state=? WHERE id=? AND job=? AND (state='offered' OR ?='quoted')", body.yes ? 'yes' : 'no', String(body.extra), j.id, j.state).changes, 'Already answered. Ring us.', 409) }
    else { must(body.what === 'accept' && j.state === 'quoted', 'Nothing to accept', 409); const sig = str(body.signature, 'Signature', 80); must(sig.toLowerCase() === j.name.toLowerCase(), 'Type your name exactly'); run("UPDATE jobs SET state='accepted', signature=? WHERE id=?", sig, j.id); run("UPDATE extras SET state='no' WHERE job=? AND state='offered'", j.id); PLAN.forEach(([name, percent], seq) => run('INSERT INTO stages(job,seq,name,percent,done) VALUES(?,?,?,?,?)', j.id, seq, name, percent, seq === 0 ? today() : null)); emit('quote.accepted', {}) }
  }); return theirs(own(params.token)) })
  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), extras: EXTRAS, jobs: all('SELECT * FROM jobs ORDER BY at DESC').map(({ token, ...j }) => ({ ...j, extras: extras(j), total: total(j), stages: j.signature ? staged(j) : [] })) }))
  route('POST', '/api/jobs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'will_it_fit', description: 'Check ridge height and pitch for a loft type', inputSchema: object({ type: { type: 'string', enum: TYPES }, height_cm: { type: 'integer' }, pitch: { type: 'integer' } }, ['type', 'height_cm']), run: (a) => { must(TYPES.includes(a.type), 'Unknown type'); return verdict(a.type, int(a.height_cm, 'Height', 50, 500), a.pitch ?? 45) } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Redbrick Lofts is running: http://localhost:${await build().listen()}`)
