// Forge Lane Metalwork: gates that close properly for decades. Site visit,
// drawings the customer approves revision by revision, deposit before iron is
// bought, galvanising where the weather asks for it, and a hanging date.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS commissions(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, piece TEXT NOT NULL, outdoor INTEGER NOT NULL, width INTEGER, height INTEGER, idea TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'asked', visit TEXT, price INTEGER, galvanise INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, hang TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS drawings(job TEXT NOT NULL REFERENCES commissions(id) ON DELETE CASCADE, rev INTEGER NOT NULL, note TEXT NOT NULL, bars INTEGER NOT NULL, top TEXT NOT NULL, date TEXT NOT NULL, verdict TEXT, comment TEXT NOT NULL DEFAULT '', PRIMARY KEY(job, rev));
`
export const PIECES = ['Garden gate', 'Driveway gates', 'Stair railing', 'Balustrade', 'Fire basket', 'Door furniture', 'Pot rack', 'Repair weld']
export const TOPS = ['Flat', 'Arched', 'Dipped']
export const STAGES = ['asked', 'visit', 'drawing', 'approved', 'forging', 'galvanising', 'ready', 'hung']
const OUTSIDE = ['Garden gate', 'Driveway gates']
// A child's head must not fit between bars: the clear gap stays under 100 mm.
export const gapMm = (widthCm, bars) => Math.round((widthCm * 10 - 14 * (bars + 2)) / (bars + 1))
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'forge-lane-metalwork', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3366), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { forge: 'Forge Lane Metalwork', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['forge', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const job = (jid) => { const j = get('SELECT * FROM commissions WHERE id=?', String(jid)); must(j, 'Not found', 404); return j }
  const drawings = (j) => all('SELECT rev, note, bars, top, date, verdict, comment FROM drawings WHERE job=? ORDER BY rev', j.id)
  const barred = (piece) => ['Garden gate', 'Driveway gates', 'Stair railing', 'Balustrade'].includes(piece)
  const ask = (b) => tx(() => { must(PIECES.includes(b.piece), 'What shall we make?'); const token = id() + id(), mail = email(b.email); run('INSERT INTO commissions(id,token,name,email,phone,address,piece,outdoor,idea,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.piece, OUTSIDE.includes(b.piece) || b.outdoor ? 1 : 0, str(b.idea, 'What you have in mind', 1500), now().getTime()); notify(mail, 'We will come and look', `Your page: /?piece=${token}`); emit('commission.asked', { piece: b.piece }); return { token } })
  const move = (jid, b, user) => tx(() => {
    const j = job(jid)
    must(!['hung', 'dropped'].includes(j.state), 'This job is finished', 409)
    if (b.what === 'visit') { must(['asked', 'visit'].includes(j.state), 'Already measured', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run("UPDATE commissions SET visit=?, state='visit' WHERE id=?", date, j.id); notify(j.email, `Site visit ${date}`, 'We will measure the opening.') }
    else if (b.what === 'drawing') { must(['visit', 'drawing'].includes(j.state), 'Measure first, and not after approval', 409); const width = int(b.width, 'Width cm', 5, 2000), height = int(b.height, 'Height cm', 5, 500), bars = int(b.bars || 0, 'Bars', 0, 200); must(TOPS.includes(b.top), 'Flat, arched or dipped'); if (barred(j.piece)) must(bars > 0 && gapMm(width, bars) < 100, `Gap would be ${gapMm(width, bars)} mm; add bars to get under 100`, 409); const rev = drawings(j).length + 1; run('INSERT INTO drawings(job,rev,note,bars,top,date) VALUES(?,?,?,?,?,?)', j.id, rev, str(b.note, 'What the drawing shows', 600), bars, b.top, today()); run("UPDATE commissions SET width=?, height=?, price=?, galvanise=?, state='drawing' WHERE id=?", width, height, int(b.price, 'Price', 100, 1e8), j.outdoor ? 1 : b.galvanise ? 1 : 0, j.id); notify(j.email, `Drawing ${rev}`, 'Approve it or tell us what to change.') }
    else if (b.what === 'payment') { must(j.price && !['asked', 'visit', 'drawing'].includes(j.state), 'Not agreed yet', 409); run('UPDATE commissions SET paid=paid+? WHERE id=?', int(b.amount, 'Amount', 1, j.price - j.paid), j.id) }
    else if (b.what === 'next') {
      const flow = STAGES.slice(3).filter((s) => s !== 'galvanising' || j.galvanise)
      const next = flow[flow.indexOf(j.state) + 1]
      must(flow.includes(j.state) && next, 'Nothing to move on', 409)
      if (next === 'forging') must(j.paid * 2 >= j.price, 'Half is needed before iron is bought', 409)
      if (next === 'ready') { const hang = day(b.hang); must(hang >= today(), 'Choose a hanging date'); run('UPDATE commissions SET hang=? WHERE id=?', hang, j.id) }
      if (next === 'hung') { must(j.hang <= today(), 'Not the hanging day yet', 409); must(j.paid === j.price, 'Balance owing', 409) }
      run('UPDATE commissions SET state=? WHERE id=?', next, j.id)
      notify(j.email, `Your ${j.piece.toLowerCase()}: ${next}`, next === 'ready' ? 'Hanging date is on your page.' : 'See your page.')
    } else { must(b.what === 'drop' && !j.paid, 'Money has been taken', 409); run("UPDATE commissions SET state='dropped' WHERE id=?", j.id) }
    audit(user.name, `${b.what} ${j.address}`)
  })
  const own = (token) => { const j = get('SELECT * FROM commissions WHERE token=?', token); must(j, 'Not found', 404); return j }
  const theirs = (j) => ({ forge: setting('forge'), phone: setting('phone'), currency: setting('currency'), name: j.name, piece: j.piece, address: j.address, state: j.state, visit: j.visit, width: j.width, height: j.height, price: j.price, paid: j.paid, galvanise: !!j.galvanise, hang: j.hang, drawings: drawings(j).map((d) => ({ ...d, gap: barred(j.piece) ? gapMm(j.width, d.bars) : null })) })

  route('GET', '/api/public/forge', 'anyone', () => ({ forge: setting('forge'), phone: setting('phone'), pieces: PIECES }))
  route('POST', '/api/public/commissions', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/piece/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/piece/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const j = own(params.token); tx(() => { must(j.state === 'drawing', 'Nothing waiting for you', 409); const last = drawings(j).at(-1); must(!last.verdict, 'We are redrawing', 409); if (body.what === 'approve') { must(Number(body.rev) === last.rev, 'There is a newer drawing', 409); run("UPDATE drawings SET verdict='approved' WHERE job=? AND rev=?", j.id, last.rev); run("UPDATE commissions SET state='approved' WHERE id=?", j.id); emit('drawing.approved', {}) } else { must(body.what === 'change', 'Unknown action'); run("UPDATE drawings SET verdict='changes', comment=? WHERE job=? AND rev=?", str(body.comment, 'What to change', 600), j.id, last.rev) } }); return theirs(own(params.token)) })
  route('GET', '/api/forge', 'staff', () => ({ today: today(), currency: setting('currency'), tops: TOPS, jobs: all("SELECT * FROM commissions WHERE state<>'dropped' ORDER BY state='hung', at").map(({ token, ...j }) => ({ ...j, drawings: drawings(j) })) }))
  route('POST', '/api/commissions/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'forge_workload', description: 'How many pieces are at each stage', inputSchema: object({}), run: () => Object.fromEntries(STAGES.map((s) => [s, get('SELECT COUNT(*) n FROM commissions WHERE state=?', s).n])) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Forge Lane Metalwork is running: http://localhost:${await build().listen()}`)
