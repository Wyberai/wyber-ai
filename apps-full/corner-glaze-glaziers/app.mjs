// Corner Glaze Glaziers: boarded today, glazed this week. Call outs queued by
// risk, a board-up record, an up front price from the measured size, the right
// glass where safety glass is required, ordering and fitting.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, service TEXT NOT NULL, broken TEXT NOT NULL, open_ INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'called', eta TEXT NOT NULL DEFAULT '', boarded TEXT, width INTEGER, height INTEGER, glass TEXT, place TEXT, price INTEGER, fit TEXT, paid INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
`
export const SERVICES = ['Emergency boarding', 'Misted unit swap', 'Shopfront pane', 'Mirror cut', 'Shower screen', 'Cat flap glass', 'Leaded repair', 'Splashback']
// Price per square metre, in pence.
export const GLASS = { 'Single float': 7000, 'Double glazed unit': 14000, 'Toughened': 16000, 'Laminated': 17500, 'Mirror': 9000, 'Leaded': 42000 }
// Where people can walk or fall into glass, only safety glass will do.
export const PLACES = { 'Window above waist height': false, 'Low level or floor to ceiling': true, 'In or beside a door': true, 'Shower or bathroom': true, 'Shopfront': true, 'On a wall': false }
const SAFE = ['Toughened', 'Laminated'], CALL_OUT = 7500, BOARDING = 6500, MIN_AREA = .3
export function quote(width, height, glass, boarded) { const area = Math.max(MIN_AREA, width * height / 1e6); return Math.round((area * GLASS[glass] + CALL_OUT + (boarded ? BOARDING : 0)) / 100) * 100 }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'corner-glaze-glaziers', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3395), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Corner Glaze Glaziers', currency: 'GBP', phone: '01234 000000', sequence: '700' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Not found', 404); return j }
  const call = (b) => tx(() => { must(SERVICES.includes(b.service), 'What do you need?'); const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email), open = b.open || b.service === 'Emergency boarding' ? 1 : 0; run('INSERT INTO jobs(id,token,ref,name,email,phone,address,service,broken,open_,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id(), token, `CG-${seq}`, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.service, str(b.broken, 'What has happened', 600), open, now().getTime()); notify(mail, `CG-${seq}: we have your call`, `/?job=${token}`); emit('callout.new', { urgent: !!open }); return { token, urgent: !!open } })
  const move = (jid, b, user) => tx(() => {
    const j = job(jid); must(!['fitted', 'cancelled'].includes(j.state), 'Closed', 409)
    if (b.what === 'eta') { must(j.state === 'called', 'Already attended', 409); const eta = str(b.eta, 'When you will be there', 80); run('UPDATE jobs SET eta=? WHERE id=?', eta, j.id); notify(j.email, 'We are on the way', eta) }
    else if (b.what === 'board') { must(j.state === 'called', 'Already attended', 409); run("UPDATE jobs SET state='safe', boarded=?, open_=0 WHERE id=?", `${today()} by ${user.name}`, j.id); notify(j.email, 'The opening is safe', 'We will measure and price it.') }
    else if (b.what === 'measure') { must(['called', 'safe', 'quoted'].includes(j.state), 'Already ordered', 409); must(!j.open_, 'Make the opening safe first', 409); const w = int(b.width, 'Width in mm', 50, 4000), hgt = int(b.height, 'Height in mm', 50, 4000); must(Object.hasOwn(GLASS, b.glass), 'Which glass?'); must(Object.hasOwn(PLACES, b.place), 'Where is it?'); must(!PLACES[b.place] || SAFE.includes(b.glass), `${b.place} needs toughened or laminated glass`, 409); const price = quote(w, hgt, b.glass, !!j.boarded); run("UPDATE jobs SET width=?, height=?, glass=?, place=?, price=?, state='quoted' WHERE id=?", w, hgt, b.glass, b.place, price, j.id); notify(j.email, 'Your price', 'Say yes on your page and we order the glass.') }
    else if (b.what === 'arrived') { must(j.state === 'ordered', 'Nothing on order', 409); run("UPDATE jobs SET state='ready' WHERE id=?", j.id); notify(j.email, 'Your glass is here', 'We will book the fitting.') }
    else if (b.what === 'fit') { must(j.state === 'ready', 'Glass not in yet', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run('UPDATE jobs SET fit=? WHERE id=?', date, j.id); notify(j.email, `Fitting ${date}`, 'Please clear the area by the window.') }
    else if (b.what === 'fitted') { must(j.state === 'ready' && j.fit && j.fit <= today(), 'Not fitting day', 409); run("UPDATE jobs SET state='fitted' WHERE id=?", j.id); notify(j.email, 'Fitted', `Balance due.`) }
    else { must(b.what === 'cancel' && !['ordered', 'ready'].includes(j.state), 'The glass is cut to size and ordered', 409); run("UPDATE jobs SET state='cancelled' WHERE id=?", j.id) }
    audit(user.name, `${b.what} ${j.ref}`)
  })
  const own = (token) => { const j = get('SELECT * FROM jobs WHERE token=?', token); must(j, 'Not found', 404); return j }
  const theirs = (j) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), ref: j.ref, address: j.address, service: j.service, state: j.state, open: !!j.open_, eta: j.eta, boarded: j.boarded, width: j.width, height: j.height, glass: j.glass, price: j.price, fit: j.fit, paid: !!j.paid })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), services: SERVICES, glass: GLASS }))
  route('POST', '/api/public/calls', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 20); return call(body) })
  route('GET', '/api/public/job/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/job/:token/accept', 'anyone', ({ params, req }) => { limit('vw:' + req.socket.remoteAddress, 20); tx(() => { const j = own(params.token); must(j.state === 'quoted', 'Nothing to accept', 409); run("UPDATE jobs SET state='ordered' WHERE id=?", j.id); emit('quote.accepted', { ref: j.ref }) }); return theirs(own(params.token)) })
  route('GET', '/api/van', 'staff', () => ({ today: today(), currency: setting('currency'), glass: Object.keys(GLASS), places: Object.keys(PLACES), jobs: all("SELECT * FROM jobs WHERE state<>'cancelled' ORDER BY state='fitted', open_ DESC, at").map(({ token, ...j }) => ({ ...j, waiting: j.open_ ? Math.floor((now().getTime() - j.at) / 60000) : 0 })) }))
  route('POST', '/api/jobs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/jobs/:id/paid', 'staff', ({ params }) => { must(run("UPDATE jobs SET paid=1 WHERE id=? AND paid=0 AND state='fitted'", params.id).changes, 'Nothing to take', 409) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'glass_price', description: 'Price in pence for a pane, sizes in millimetres', inputSchema: object({ width: { type: 'integer' }, height: { type: 'integer' }, glass: { type: 'string', enum: Object.keys(GLASS) } }, ['width', 'height', 'glass']), run: (a) => { must(Object.hasOwn(GLASS, a.glass) && a.width > 0 && a.height > 0, 'Check the sizes and glass'); return { pence: quote(a.width, a.height, a.glass, false) } } })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Corner Glaze Glaziers is running: http://localhost:${await build().listen()}`)
