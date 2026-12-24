// Pinwheel Party Entertainers: forty children, one calm adult in charge. Acts
// suited to the age, entertainers with checks in date, gaps between parties for
// travel, a second adult for big groups, and an arrive-early run sheet.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS performers(id TEXT PRIMARY KEY, name TEXT NOT NULL, acts TEXT NOT NULL, check_until TEXT NOT NULL, insured_until TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS parties(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, parent TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, venue TEXT NOT NULL, child TEXT NOT NULL, ages TEXT NOT NULL, children INTEGER NOT NULL, act TEXT NOT NULL, date TEXT NOT NULL, start INTEGER NOT NULL, mins INTEGER NOT NULL, price INTEGER NOT NULL, performer TEXT REFERENCES performers(id), helper INTEGER NOT NULL, notes TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'held', paid INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
`
export const AGES = ['Toddlers', 'Infants', 'Juniors']
export const ACTS = { 'Magic show': ['Infants', 'Juniors'], 'Bubble party': ['Toddlers', 'Infants'], 'Science bangs': ['Juniors'], 'Puppet theatre': ['Toddlers', 'Infants'], 'Disco games': ['Infants', 'Juniors'], 'Circus skills': ['Juniors'], 'Face painting': ['Toddlers', 'Infants', 'Juniors'], 'Treasure hunt': ['Infants', 'Juniors'] }
const BASE = 14000, PER_HALF_HOUR = 4000, HELPER = 5000, BIG = 30, EARLY = 30, TRAVEL = 60
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const price = (mins, children) => BASE + Math.max(0, mins - 60) / 30 * PER_HALF_HOUR + (children > BIG ? HELPER : 0)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pinwheel-party-entertainers', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3397), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { company: 'Pinwheel Party Entertainers', currency: 'GBP', phone: '01234 000000', sequence: '500' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['company', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const cleared = (p, act, date) => p.active && JSON.parse(p.acts).includes(act) && p.check_until >= date && p.insured_until >= date
  const available = (p, date, start, mins, self = '') => !all("SELECT start, mins FROM parties WHERE performer=? AND date=? AND state<>'cancelled' AND id<>?", p.id, date, self).some((x) => !(start + mins + TRAVEL + EARLY <= x.start || x.start + x.mins + TRAVEL + EARLY <= start))
  const who = (act, date, start, mins, self) => all('SELECT * FROM performers ORDER BY name').filter((p) => cleared(p, act, date) && available(p, date, start, mins, self))
  const check = (b) => {
    must(AGES.includes(b.ages), 'How old are they?'); must(ACTS[b.act], 'Which act?'); must(ACTS[b.act].includes(b.ages), `${b.act} does not suit ${b.ages.toLowerCase()}`, 409)
    const date = day(b.date); must(date > addDays(today(), 3), 'At least four days ahead, please'); const [hh, mm] = String(b.time).split(':').map(Number); const start = hh * 60 + mm; must(start >= 9 * 60 && start <= 19 * 60 && mm % 15 === 0, 'A start between 9 and 7, on the quarter hour')
    const mins = int(b.mins, 'Length', 60, 180); must(mins % 30 === 0, 'Whole half hours'); const children = int(b.children, 'How many children', 1, 60)
    const free = who(b.act, date, start, mins)
    return { date, start, mins, children, free, price: price(mins, children), helper: children > BIG }
  }
  const book = (b) => tx(() => {
    const c = check(b); must(c.free.length, 'Nobody is free for that then', 409); must(b.adult, 'A grown-up of yours must stay in the room')
    const seq = Number(setting('sequence')) + 1; run("UPDATE settings SET value=? WHERE key='sequence'", String(seq)); const token = id() + id(), mail = email(b.email)
    run('INSERT INTO parties(id,token,ref,parent,email,phone,venue,child,ages,children,act,date,start,mins,price,performer,helper,notes,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, `PW-${seq}`, str(b.parent, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.venue, 'Venue address', 200), str(b.child, 'Birthday child', 60), b.ages, c.children, b.act, c.date, c.start, c.mins, c.price, c.free[0].id, c.helper ? 1 : 0, text(b.notes, 400), now().getTime())
    notify(mail, `PW-${seq}: ${c.date} held`, `/?party=${token}`); emit('party.held', { date: c.date }); return { token, price: c.price }
  })
  const own = (token) => { const p = get('SELECT * FROM parties WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ company: setting('company'), phone: setting('phone'), currency: setting('currency'), ref: p.ref, child: p.child, ages: p.ages, children: p.children, act: p.act, date: p.date, start: clock(p.start), arrive: clock(p.start - EARLY), end: clock(p.start + p.mins), venue: p.venue, price: p.price, state: p.state, paid: !!p.paid, helper: !!p.helper, performer: p.state === 'confirmed' ? get('SELECT name FROM performers WHERE id=?', p.performer)?.name ?? '' : '', notes: p.notes, canChange: p.state !== 'cancelled' && p.date > addDays(today(), 7) })
  const change = (p, b) => tx(() => { must(p.state !== 'cancelled', 'Cancelled', 409); if (b.what === 'notes') run('UPDATE parties SET notes=? WHERE id=?', text(b.notes, 400), p.id); else { must(b.what === 'cancel' && theirs(p).canChange, `Within a week, please ring ${setting('phone')}`, 409); run("UPDATE parties SET state='cancelled' WHERE id=?", p.id) } })

  route('GET', '/api/public/company', 'anyone', () => ({ company: setting('company'), phone: setting('phone'), currency: setting('currency'), today: today(), ages: AGES, acts: ACTS }))
  route('POST', '/api/public/check', 'anyone', ({ body, req }) => { limit('c:' + req.socket.remoteAddress, 60); const c = check(body); return { free: c.free.length > 0, price: c.price, helper: c.helper } })
  route('POST', '/api/public/parties', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return book(body) })
  route('GET', '/api/public/party/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/party/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); change(own(params.token), body); return theirs(own(params.token)) })
  route('GET', '/api/backstage', 'staff', () => ({ today: today(), currency: setting('currency'), acts: Object.keys(ACTS), performers: all('SELECT * FROM performers ORDER BY active DESC, name').map((p) => ({ ...p, acts: JSON.parse(p.acts), expiring: p.active && (p.check_until <= addDays(today(), 30) || p.insured_until <= addDays(today(), 30)) })), parties: all("SELECT * FROM parties WHERE state<>'cancelled' AND date>=? ORDER BY date, start", addDays(today(), -30)).map(({ token, ...p }) => ({ ...p, time: clock(p.start), arrive: clock(p.start - EARLY), cover: who(p.act, p.date, p.start, p.mins, p.id).map((x) => ({ id: x.id, name: x.name })) })) }))
  route('POST', '/api/performers', 'owner', ({ body }) => { const acts = Object.keys(ACTS).filter((a) => (body.acts ?? []).includes(a)); must(acts.length, 'Which acts?'); const values = [str(body.name, 'Name', 80), JSON.stringify(acts), day(body.check_until), day(body.insured_until)]; if (body.id) must(run('UPDATE performers SET name=?, acts=?, check_until=?, insured_until=?, active=? WHERE id=?', ...values, body.active === false ? 0 : 1, String(body.id)).changes, 'Not found', 404); else run('INSERT INTO performers(id,name,acts,check_until,insured_until) VALUES(?,?,?,?,?)', id(), ...values) })
  route('POST', '/api/parties/:id', 'staff', ({ params, body, user }) => tx(() => {
    const p = get('SELECT * FROM parties WHERE id=?', params.id); must(p && p.state !== 'cancelled', 'Not found', 404)
    if (body.what === 'assign') { const x = who(p.act, p.date, p.start, p.mins, p.id).find((c) => c.id === body.performer); must(x, 'They are not cleared and free for this one', 409); run('UPDATE parties SET performer=? WHERE id=?', x.id, p.id) }
    else if (body.what === 'confirm') { must(p.state === 'held', 'Already confirmed', 409); must(who(p.act, p.date, p.start, p.mins, p.id).some((x) => x.id === p.performer), 'Assign someone with checks in date', 409); run("UPDATE parties SET state='confirmed' WHERE id=?", p.id); notify(p.email, `${p.ref} confirmed`, `We arrive at ${clock(p.start - EARLY)}.`) }
    else if (body.what === 'paid') { must(!p.paid, 'Already paid', 409); run('UPDATE parties SET paid=1 WHERE id=?', p.id) }
    else { must(body.what === 'cancel', 'Unknown action'); run("UPDATE parties SET state='cancelled' WHERE id=?", p.id); notify(p.email, `${p.ref} cancelled`, `Please ring ${setting('phone')}.`) }
    audit(user.name, `${body.what} ${p.ref}`)
  }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'acts_for_age', description: 'Acts that suit an age group', inputSchema: object({ ages: { type: 'string', enum: AGES } }, ['ages']), run: (a) => Object.keys(ACTS).filter((k) => ACTS[k].includes(a.ages)) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pinwheel Party Entertainers is running: http://localhost:${await build().listen()}`)
