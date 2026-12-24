// Evergreen Tree Care: climb, cut, clear. A free look, a written quote, and no
// saw started until the nest check and any tree permit are recorded.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, work TEXT NOT NULL, about TEXT NOT NULL, urgent INTEGER NOT NULL, survey TEXT, state TEXT NOT NULL DEFAULT 'asked', scope TEXT, price INTEGER, quoted TEXT, protected INTEGER, permit TEXT, permitref TEXT NOT NULL DEFAULT '', date TEXT, crew TEXT, nests TEXT, report TEXT NOT NULL DEFAULT '', paid TEXT, at INTEGER NOT NULL);
`
export const WORK = ['Crown reduction', 'Dead wood removal', 'Sectional felling', 'Stump grinding', 'Hedge reduction', 'Storm call out', 'Planting', 'Safety report']
export const CREWS = ['North van', 'South van']
const VALID = 30
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'evergreen-tree-care', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3341), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { firm: 'Evergreen Tree Care', currency: 'GBP', phone: '01234 000000' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['firm', 'currency', 'phone'] })
  const today = () => isoDay(now())
  const job = (jid) => { const j = get('SELECT * FROM jobs WHERE id=?', String(jid)); must(j, 'Job not found', 404); return j }
  const ask = (b) => tx(() => { must(WORK.includes(b.work), 'What needs doing?'); const token = id() + id(), mail = email(b.email), urgent = b.work === 'Storm call out' ? 1 : 0; run('INSERT INTO jobs(id,token,name,email,phone,address,work,about,urgent,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), token, str(b.name, 'Your name', 80), mail, str(b.phone, 'Phone', 30), str(b.address, 'Address', 200), b.work, str(b.about, 'About the tree', 800), urgent, now().getTime()); notify(mail, urgent ? 'We have your storm call' : 'We will arrange a free look', `If anything is on a wire, stay away and ring the power company. Us: ${setting('phone')}.`); emit('survey.asked', { urgent: !!urgent }); return { token } })
  // A permit is needed for a protected tree; storm work on a dangerous tree is exempt but must be written up.
  const move = (jid, b, user) => tx(() => {
    const j = job(jid)
    if (b.what === 'survey') { must(['asked', 'surveying'].includes(j.state), 'Already quoted', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); run("UPDATE jobs SET state='surveying', survey=? WHERE id=?", date, j.id); notify(j.email, `We will look on ${date}`, 'You do not need to be in if we can see the tree.') }
    else if (b.what === 'quote') { must(['surveying', 'quoted', 'declined'].includes(j.state) || (j.urgent && j.state === 'asked'), 'Look first', 409); const prot = b.protected === true || b.protected === 'on'; run("UPDATE jobs SET state='quoted', scope=?, price=?, quoted=?, protected=?, permit=?, permitref='' WHERE id=?", str(b.scope, 'What we will do', 1500), int(b.price, 'Price', 1, 1e8), today(), prot ? 1 : 0, prot ? (j.urgent ? 'exempt' : 'needed') : 'none', j.id); notify(j.email, 'Your written quote', `It holds for ${VALID} days. Accept it on your job page.`) }
    else if (b.what === 'permit') { must(['needed', 'applied'].includes(j.permit), 'No permit to record', 409); must(['applied', 'granted', 'refused'].includes(b.permit), 'Applied, granted or refused'); run('UPDATE jobs SET permit=?, permitref=? WHERE id=?', b.permit, str(b.permitref, 'Council reference', 60), j.id); notify(j.email, `Tree permit ${b.permit}`, 'Details on your job page.') }
    else if (b.what === 'book') { must(j.state === 'accepted' || j.state === 'booked', 'The quote is not accepted', 409); must(['none', 'granted', 'exempt'].includes(j.permit), 'Wait for the permit', 409); const date = day(b.date); must(date >= today(), 'Not in the past'); must(CREWS.includes(b.crew), 'Which van?'); must(!get("SELECT 1 FROM jobs WHERE crew=? AND date=? AND state='booked' AND id<>?", b.crew, date, j.id), 'That van is booked', 409); run("UPDATE jobs SET state='booked', date=?, crew=?, nests=NULL WHERE id=?", date, b.crew, j.id); notify(j.email, `Booked for ${date}`, 'Please move cars from under the tree.') }
    else if (b.what === 'nests') { must(j.state === 'booked' && j.date === today(), 'Check on the day', 409); must(['clear', 'found'].includes(b.nests), 'Clear or found'); if (b.nests === 'found') { run("UPDATE jobs SET state='accepted', date=NULL, crew=NULL, nests='found' WHERE id=?", j.id); notify(j.email, 'We found an active nest', 'We cannot cut today and will rebook once it is empty.') } else run("UPDATE jobs SET nests='clear' WHERE id=?", j.id) }
    else if (b.what === 'done') { must(j.state === 'booked', 'Not booked', 409); must(j.nests === 'clear', 'Record the nest check first', 409); run("UPDATE jobs SET state='done', report=? WHERE id=?", str(b.report, 'What was done and left', 1000), j.id); notify(j.email, 'All done and tidied', 'Your report and invoice are on your job page.') }
    else { must(b.what === 'paid', 'Unknown action'); must(j.state === 'done' && !j.paid, 'Nothing to take', 409); run('UPDATE jobs SET paid=? WHERE id=?', today(), j.id) }
    audit(user.name, `${b.what} ${j.address}`)
  })
  const lapsed = (j) => j.state === 'quoted' && addDays(j.quoted, VALID) < today()
  const own = (token) => { const j = get('SELECT * FROM jobs WHERE token=?', token); must(j, 'Not found', 404); return j }
  const theirs = (j) => ({ firm: setting('firm'), phone: setting('phone'), currency: setting('currency'), address: j.address, work: j.work, state: j.state, survey: j.survey, scope: j.scope, price: j.price, permit: j.permit, permitref: j.permitref, date: j.date, nests: j.nests, report: j.report, paid: j.paid, lapsed: lapsed(j), holds: j.quoted && addDays(j.quoted, VALID) })

  route('GET', '/api/public/firm', 'anyone', () => ({ firm: setting('firm'), phone: setting('phone'), work: WORK }))
  route('POST', '/api/public/jobs', 'anyone', ({ body, req }) => { limit('j:' + req.socket.remoteAddress, 20); return ask(body) })
  route('GET', '/api/public/job/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/job/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 20); const j = own(params.token); tx(() => { must(j.state === 'quoted', 'Nothing to answer', 409); if (body.what === 'accept') { must(!lapsed(j), 'That quote has run out. Ring us.', 409); run("UPDATE jobs SET state='accepted' WHERE id=?", j.id); emit('quote.accepted', {}) } else { must(body.what === 'decline', 'Unknown action'); run("UPDATE jobs SET state='declined' WHERE id=?", j.id) } }); return theirs(own(params.token)) })
  route('GET', '/api/yard', 'staff', () => ({ today: today(), currency: setting('currency'), crews: CREWS, jobs: all("SELECT * FROM jobs WHERE state<>'declined' AND NOT (state='done' AND paid IS NOT NULL) ORDER BY urgent DESC, at").map(({ token, ...j }) => ({ ...j, lapsed: lapsed(j) })) }))
  route('POST', '/api/jobs/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'climbing_diary', description: 'Booked tree jobs by date and van. No customer details.', inputSchema: object({}), run: () => all("SELECT date, crew, work, permit, nests FROM jobs WHERE state='booked' ORDER BY date, crew") })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Evergreen Tree Care is running: http://localhost:${await build().listen()}`)
