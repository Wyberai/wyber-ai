// Tindall Roofing: dry rooms before the next storm. Quote requests with photos,
// leaks jumping the queue, surveys, fixed written quotes that expire, acceptance
// by the customer, and before and after photos of the job.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, type TEXT NOT NULL, from_ INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, service TEXT NOT NULL REFERENCES services(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, what TEXT NOT NULL, leaking INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'new', survey TEXT, work TEXT, quote_note TEXT NOT NULL DEFAULT '', total INTEGER, expires TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lines(job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, what TEXT NOT NULL, amount INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, kind TEXT NOT NULL, data TEXT NOT NULL);
`
const STARTERS = [['Slipped tile repair', 'Repair', 12000], ['Flat roof replacement', 'Replacement', 180000], ['Chimney flashing', 'Repair', 24000], ['Gutter clear and reline', 'Repair', 9000], ['Full re-slate', 'Replacement', 650000], ['Skylight fitting', 'Replacement', 95000], ['Storm damage cover', 'Repair', 15000], ['Annual inspection', 'Survey', 9000]]
const picture = (v) => { const s = String(v ?? ''); must(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 500_000, 'A JPEG, PNG or WebP photo under 350 KB'); return s }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tindall-roofing', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 2_100_000, port: options.port ?? Number(process.env.PORT || 3301), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { firm: 'Tindall Roofing', phone: '01234 000000', currency: 'GBP' }); if (!get('SELECT 1 FROM services LIMIT 1')) for (const s of STARTERS) run('INSERT INTO services(id,name,type,from_) VALUES(?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'phone', 'currency'] })
  const today = () => isoDay(now())
  const services = () => all('SELECT * FROM services WHERE active=1 ORDER BY rowid')
  const expired = (j) => j.state === 'quoted' && j.expires < today()
  const view = (j) => ({ ...j, stage: expired(j) ? 'expired' : j.state, service_name: get('SELECT name FROM services WHERE id=?', j.service).name, lines: all('SELECT what, amount FROM lines WHERE job=?', j.id), photos: all('SELECT id, kind, data FROM photos WHERE job=? ORDER BY rowid', j.id) })
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  // Leaks first, then oldest waiting.
  const jobs = () => all("SELECT * FROM jobs ORDER BY CASE WHEN state IN ('done','declined') THEN 1 ELSE 0 END, leaking DESC, created").map(view)
  const enquire = (b) => tx(() => {
    const s = get('SELECT * FROM services WHERE id=? AND active=1', String(b.service)); must(s, 'Choose a service', 404)
    const photos = Array.isArray(b.photos) ? b.photos : []; must(photos.length <= 4, 'Up to four photos')
    const jid = id(), token = id() + id()
    run('INSERT INTO jobs(id,token,service,name,email,phone,address,what,leaking,created) VALUES(?,?,?,?,?,?,?,?,?,?)', jid, token, s.id, str(b.name, 'Your name', 80), email(b.email), str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), str(b.what, 'What is happening', 800), b.leaking ? 1 : 0, now().getTime())
    for (const p of photos) run('INSERT INTO photos VALUES(?,?,?,?)', id(), jid, 'sent', picture(p))
    if (b.leaking) notify(get("SELECT email FROM users WHERE role='owner'")?.email ?? 'owner', `Water coming in: ${b.address}`, `${b.name} ${b.phone}`)
    emit('quote.requested', { service: s.name, leaking: !!b.leaking })
    return { token }
  })
  const survey = (jid, b) => { const j = job(jid); must(['new', 'survey'].includes(j.state), 'Already quoted', 409); const date = day(b.date); must(date >= today(), 'Pick today or later'); must(get("SELECT COUNT(*) n FROM jobs WHERE survey=? AND id<>? AND state='survey'", date, j.id).n < 3, 'Three surveys that day already', 409); run("UPDATE jobs SET state='survey', survey=? WHERE id=?", date, j.id); notify(j.email, `Roof survey on ${date}`, 'We will ring when we are on the way.') }
  const quote = (jid, b, user) => tx(() => {
    const j = job(jid); must(['new', 'survey', 'quoted'].includes(j.state), 'Too late to requote', 409)
    const lines = Array.isArray(b.lines) ? b.lines : []; must(lines.length >= 1 && lines.length <= 20, 'Add at least one line')
    run('DELETE FROM lines WHERE job=?', j.id)
    let total = 0
    for (const l of lines) { const amount = int(l.amount, 'Amount', 1, 1e8); total += amount; run('INSERT INTO lines VALUES(?,?,?)', j.id, str(l.what, 'Line', 120), amount) }
    const expires = addDays(today(), 30)
    run("UPDATE jobs SET state='quoted', total=?, expires=?, quote_note=? WHERE id=?", total, expires, text(b.note, 500), j.id)
    notify(j.email, 'Your fixed price', `Open your job page to see and accept it. It holds until ${expires}.`)
    audit(user.name, `quoted ${j.address}`)
  })
  const move = (jid, b, user) => tx(() => {
    const j = job(jid)
    if (b.what === 'schedule') { must(['accepted', 'booked'].includes(j.state), 'Not accepted yet', 409); const date = day(b.date); must(date >= today(), 'Pick today or later'); run("UPDATE jobs SET state='booked', work=? WHERE id=?", date, j.id); notify(j.email, `Work booked for ${date}`, 'We will take photos before and after.') }
    else if (b.what === 'done') { must(j.state === 'booked', 'Not booked', 409); must(get("SELECT 1 FROM photos WHERE job=? AND kind='after'", j.id), 'Add an after photo first', 409); run("UPDATE jobs SET state='done' WHERE id=?", j.id) }
    else if (b.what === 'photo') { must(['before', 'after'].includes(b.kind), 'Before or after?'); must(get('SELECT COUNT(*) n FROM photos WHERE job=?', j.id).n < 12, 'Photo limit reached', 409); run('INSERT INTO photos VALUES(?,?,?,?)', id(), j.id, b.kind, picture(b.photo)) }
    else { must(b.what === 'close', 'Unknown action'); must(j.state !== 'done', 'Already done', 409); run("UPDATE jobs SET state='declined' WHERE id=?", j.id) }
    audit(user.name, `${b.what} ${j.address}`)
  })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), services: services().map(({ id: i, name, type, from_ }) => ({ id: i, name, type, from: from_ })) }))
  route('POST', '/api/public/jobs', 'anyone', ({ body, req }) => { limit('enq:' + req.socket.remoteAddress, 6); return enquire(body) })
  const own = (token) => { const j = get('SELECT * FROM jobs WHERE token=?', token); must(j, 'Not found', 404); return j }
  const theirs = (j) => { const v = view(j); return { firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), service: v.service_name, address: v.address, stage: v.stage, survey: v.survey, work: v.work, total: v.total, expires: v.expires, note: v.quote_note, lines: v.lines, photos: v.photos } }
  route('GET', '/api/public/job/:token', 'anyone', ({ params, req }) => { limit('j:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/job/:token/answer', 'anyone', ({ params, body, req }) => { limit('a:' + req.socket.remoteAddress, 10); const j = own(params.token); must(j.state === 'quoted', 'Nothing to answer', 409); must(!expired(j), 'This price has run out. Ask us to renew it.', 409); run('UPDATE jobs SET state=? WHERE id=?', body.accept ? 'accepted' : 'declined', j.id); emit(body.accept ? 'quote.accepted' : 'quote.declined', { address: j.address, total: j.total }); return theirs(own(params.token)) })
  route('GET', '/api/board', 'staff', () => ({ today: today(), currency: setting('currency'), jobs: jobs(), services: services() }))
  route('POST', '/api/jobs/:id/survey', 'staff', ({ params, body }) => survey(params.id, body))
  route('POST', '/api/jobs/:id/quote', 'owner', ({ params, body, user }) => quote(params.id, body, user))
  route('POST', '/api/jobs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/services', 'owner', ({ body }) => { run('INSERT INTO services(id,name,type,from_) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET type=excluded.type, from_=excluded.from_, active=1', id(), str(body.name, 'Name', 60), str(body.type, 'Type', 30), int(body.from, 'From price', 0, 1e8)) })
  route('DELETE', '/api/services/:id', 'owner', ({ params }) => { must(run('UPDATE services SET active=0 WHERE id=?', params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'roofing_pipeline', description: 'Open jobs with leaks first, without contact details', inputSchema: object({}), run: () => jobs().filter((j) => !['done', 'declined'].includes(j.state)).map((j) => ({ service: j.service_name, address: j.address, stage: j.stage, leaking: !!j.leaking, survey: j.survey, work: j.work, quoted: j.total === null ? null : j.total / 100 })) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tindall Roofing is running: http://localhost:${await build().listen()}`)
