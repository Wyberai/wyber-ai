// Halden Electrical: safe wiring, explained first. Faults triaged for danger with
// plain safety advice, morning or afternoon windows with a van's capacity,
// a quote before work, and a certificate with a renewal date afterwards.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, type TEXT NOT NULL, from_ INTEGER NOT NULL, renew_months INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, service TEXT NOT NULL REFERENCES services(id), name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, what TEXT NOT NULL, signs TEXT NOT NULL, urgent INTEGER NOT NULL, date TEXT, window_ TEXT, state TEXT NOT NULL DEFAULT 'requested', quote INTEGER, quote_note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS certs(id TEXT PRIMARY KEY, visit TEXT NOT NULL REFERENCES visits(id), number TEXT UNIQUE NOT NULL, issued TEXT NOT NULL, renew TEXT, result TEXT NOT NULL, findings TEXT NOT NULL, by_ TEXT NOT NULL);
`
export const SIGNS = { 'Burning smell or scorch marks': 'Switch off at the fuse box if you can do so safely. If there is smoke or fire, leave and call 999.', 'Someone has had a shock': 'Get medical help even if they feel fine. Do not use that circuit.', 'Water near electrics': 'Do not touch. Turn off the main switch only if the floor and your hands are dry.', 'Fuse keeps tripping': 'Unplug what was last switched on and leave the circuit off if it trips again.', 'No power to part of the house': 'Check your fuse box, and whether neighbours have power.' }
const DANGER = ['Burning smell or scorch marks', 'Someone has had a shock', 'Water near electrics']
const STARTERS = [['Fault finding', 'Repair', 8500, 0], ['Fuse board upgrade', 'Install', 52000, 0], ['EV charger', 'Install', 90000, 0], ['Extra sockets', 'Install', 12000, 0], ['Garden lighting', 'Install', 30000, 0], ['Smoke alarms', 'Install', 9000, 12], ['Landlord report', 'Test', 16000, 60], ['Full rewire', 'Install', 420000, 120]]
const WINDOWS = ['8 to 12', '12 to 5']
const addMonths = (date, n) => { const d = new Date(date + 'T12:00:00'); d.setMonth(d.getMonth() + n); return isoDay(d) }
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'halden-electrical', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3308), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run, get }) => { defaults(run, { firm: 'Halden Electrical', phone: '01234 000000', currency: 'GBP', vans: '2' }); if (!get('SELECT 1 FROM services LIMIT 1')) for (const s of STARTERS) run('INSERT INTO services VALUES(?,?,?,?,?)', id(), ...s) } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'phone', 'currency', 'vans'] })
  const today = () => isoDay(now())
  const services = () => all('SELECT * FROM services ORDER BY rowid')
  // Each van does two jobs in a window.
  const room = (date, w, except = '') => Number(setting('vans')) * 2 - get("SELECT COUNT(*) n FROM visits WHERE date=? AND window_=? AND id<>? AND state IN ('requested','booked')", date, w, except).n
  const windows = () => { const out = []; for (let i = 1; out.length < 14 && i < 30; i++) { const d = addDays(today(), i); if ([0, 6].includes(new Date(d + 'T12:00:00').getDay())) continue; for (const w of WINDOWS) if (room(d, w) > 0) out.push({ date: d, window: w }) } return out }
  const view = (v) => { const { token, ...rest } = v; return { ...rest, signs: JSON.parse(v.signs), service_name: get('SELECT name FROM services WHERE id=?', v.service).name, cert: get('SELECT number, issued, renew, result FROM certs WHERE visit=?', v.id) ?? null } }
  const visit = (vid) => { const v = get('SELECT * FROM visits WHERE id=?', String(vid)); must(v, 'Visit not found', 404); return v }
  const request = (b) => tx(() => {
    const s = get('SELECT * FROM services WHERE id=?', String(b.service)); must(s, 'Choose a service', 404)
    const signs = Array.isArray(b.signs) ? b.signs.filter((x) => x in SIGNS) : []
    const urgent = signs.some((x) => DANGER.includes(x))
    // Danger does not wait for a slot: it is phoned through at once.
    if (!urgent) must(windows().some((w) => w.date === b.date && w.window === b.window), 'That window has just filled', 409)
    const token = id() + id(), mail = email(b.email)
    run('INSERT INTO visits(id,token,service,name,email,phone,address,what,signs,urgent,date,window_,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', id(), token, s.id, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), str(b.what, 'What is happening', 600), JSON.stringify(signs), urgent ? 1 : 0, urgent ? today() : b.date, urgent ? 'now' : b.window, now().getTime())
    if (urgent) notify(get("SELECT email FROM users WHERE role='owner'")?.email ?? 'owner', `URGENT: ${b.address}`, `${signs.join(', ')}. Ring ${b.phone}.`)
    emit('visit.requested', { urgent, service: s.name })
    return { token, urgent }
  })
  const move = (vid, b, user) => tx(() => {
    const v = visit(vid)
    if (b.what === 'book') { must(['requested', 'booked'].includes(v.state), 'Cannot rebook', 409); const date = day(b.date); must(date >= today(), 'Pick today or later'); must(WINDOWS.includes(b.window), 'Choose a window'); must(room(date, b.window, v.id) > 0, 'That window is full', 409); run("UPDATE visits SET state='booked', date=?, window_=? WHERE id=?", date, b.window, v.id); notify(v.email, `We will be with you ${date}, ${b.window}`, 'We ring when we are on the way.') }
    else if (b.what === 'quote') { must(!['done', 'cancelled'].includes(v.state), 'Already closed', 409); run('UPDATE visits SET quote=?, quote_note=? WHERE id=?', int(b.quote, 'Price', 100, 1e9), str(b.note, 'What the price covers', 600), v.id); notify(v.email, 'Your quote', 'Open your page to read it.') }
    else if (b.what === 'certify') { must(v.state === 'booked', 'Book the visit first', 409); must(['Satisfactory', 'Unsatisfactory'].includes(b.result), 'Result?'); const s = get('SELECT * FROM services WHERE id=?', v.service); const number = `HE-${today().slice(0, 4)}-${String(get('SELECT COUNT(*) n FROM certs').n + 1).padStart(4, '0')}`; run('INSERT INTO certs VALUES(?,?,?,?,?,?,?,?)', id(), v.id, number, today(), s.renew_months ? addMonths(today(), s.renew_months) : null, b.result, str(b.findings, 'Findings', 2000), user.name); run("UPDATE visits SET state='done' WHERE id=?", v.id); notify(v.email, `Certificate ${number}`, 'It is on your visit page now.') }
    else { must(b.what === 'cancel' && !['done', 'cancelled'].includes(v.state), 'Cannot cancel', 409); run("UPDATE visits SET state='cancelled' WHERE id=?", v.id) }
    audit(user.name, `${b.what} ${v.address}`)
  })
  const renewals = () => all("SELECT c.number, c.renew, v.name, v.email, v.address, s.name service FROM certs c JOIN visits v ON v.id=c.visit JOIN services s ON s.id=v.service WHERE c.renew IS NOT NULL AND c.renew<=? AND NOT EXISTS(SELECT 1 FROM certs c2 JOIN visits v2 ON v2.id=c2.visit WHERE v2.address=v.address AND v2.service=v.service AND c2.issued>c.issued) ORDER BY c.renew", addDays(today(), 60))

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), signs: SIGNS, danger: DANGER, windows: windows(), services: services().map((s) => ({ id: s.id, name: s.name, type: s.type, from: s.from_ })) }))
  route('POST', '/api/public/visits', 'anyone', ({ body, req }) => { limit('v:' + req.socket.remoteAddress, 8); return request(body) })
  route('GET', '/api/public/visit/:token', 'anyone', ({ params, req }) => { limit('r:' + req.socket.remoteAddress, 60); const v = get('SELECT * FROM visits WHERE token=?', params.token); must(v, 'Not found', 404); const x = view(v); return { firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), service: x.service_name, address: x.address, state: x.state, urgent: !!x.urgent, date: x.date, window: x.window_, quote: x.quote, note: x.quote_note, advice: x.signs.map((s) => SIGNS[s]), cert: x.cert && { ...x.cert, ...get('SELECT findings, by_ FROM certs WHERE visit=?', v.id) } } })
  route('GET', '/api/board', 'staff', () => ({ today: today(), currency: setting('currency'), windows: WINDOWS, services: services(), visits: all('SELECT * FROM visits ORDER BY urgent DESC, date, window_, created').map(view), renewals: renewals() }))
  route('POST', '/api/visits/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/services/:id', 'owner', ({ params, body }) => { must(run('UPDATE services SET from_=?, renew_months=? WHERE id=?', int(body.from, 'From price', 0, 1e9), int(body.renew_months, 'Renewal months', 0, 240), params.id).changes, 'Not found', 404) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'electrical_day', description: 'Urgent and booked visits and certificates coming up for renewal', inputSchema: object({}), run: () => ({ open: all("SELECT * FROM visits WHERE state IN ('requested','booked') ORDER BY urgent DESC, date").map(view).map((v) => ({ service: v.service_name, address: v.address, urgent: !!v.urgent, date: v.date, window: v.window_, state: v.state })), renewals: renewals().map((r) => ({ certificate: r.number, address: r.address, due: r.renew })) }) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Halden Electrical is running: http://localhost:${await build().listen()}`)
