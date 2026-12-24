// Holloway Antiques Restoration: the chair your grandmother sat in. Photos in,
// an honest estimate (including advice to leave it alone), a bench queue, photos
// of the work and collection once paid.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS pieces(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, piece TEXT NOT NULL, craft TEXT NOT NULL, story TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'photos', verdict TEXT NOT NULL DEFAULT '', low INTEGER, high INTEGER, weeks INTEGER, final INTEGER, received TEXT, paid TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, piece TEXT NOT NULL REFERENCES pieces(id) ON DELETE CASCADE, stage TEXT NOT NULL, type TEXT NOT NULL, data TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
`
export const CRAFTS = ['Wood', 'Upholstery', 'Metal']
const MAGIC = { 'image/jpeg': 'ffd8ff', 'image/png': '89504e47', 'image/webp': '52494646' }
const PER = 12
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'holloway-antiques-restoration', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, maxBody: 4 * 1024 * 1024, port: options.port ?? Number(process.env.PORT || 3346), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { workshop: 'Holloway Antiques Restoration', currency: 'GBP' }) })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['workshop', 'currency'] })
  const today = () => isoDay(now())
  const piece = (pid) => { const p = get('SELECT * FROM pieces WHERE id=?', String(pid)); must(p, 'Piece not found', 404); return p }
  const addPhoto = (p, stage, b) => { must(Object.hasOwn(MAGIC, b.type), 'A JPG, PNG or WebP photo'); must(typeof b.data === 'string' && b.data.length <= 2_000_000 && /^[A-Za-z0-9+/]+=*$/.test(b.data), 'Photo up to 1.5 MB'); must(Buffer.from(b.data, 'base64').subarray(0, 4).toString('hex').startsWith(MAGIC[b.type]), 'That is not a photo'); must(get('SELECT COUNT(*) n FROM photos WHERE piece=?', p.id).n < PER, `Up to ${PER} photos`, 409); run('INSERT INTO photos VALUES(?,?,?,?,?,?)', id(), p.id, stage, b.type, b.data, text(b.note, 200)) }
  const photos = (p) => all('SELECT stage, type, data, note FROM photos WHERE piece=? ORDER BY rowid', p.id)
  const send = (b) => tx(() => { must(CRAFTS.includes(b.craft), 'Wood, upholstery or metal?'); const token = id() + id(), mail = email(b.email), ref = 'H' + id().slice(0, 6).toUpperCase(); run('INSERT INTO pieces(id,token,ref,name,email,piece,craft,story,at) VALUES(?,?,?,?,?,?,?,?,?)', id(), token, ref, str(b.name, 'Your name', 80), mail, str(b.piece, 'What is it', 100), b.craft, str(b.story, 'Its story and what is wrong', 1000), now().getTime()); notify(mail, `We have your note ${ref}`, `Add photos here: /?piece=${token}`); emit('piece.sent', { ref }); return { token } })
  const move = (pid, b, user) => tx(() => {
    const p = piece(pid)
    if (b.what === 'estimate') { must(['photos', 'estimated'].includes(p.state), 'Already agreed', 409); must(get('SELECT 1 FROM photos WHERE piece=?', p.id), 'Wait for photos', 409); const low = int(b.low, 'From', 1, 1e8), high = int(b.high, 'Up to', 1, 1e8); must(high >= low, 'The top price cannot be under the bottom one'); run("UPDATE pieces SET state='estimated', verdict=?, low=?, high=?, weeks=? WHERE id=?", str(b.verdict, 'Your honest view', 1500), low, high, int(b.weeks, 'Weeks', 1, 52), p.id); notify(p.email, `Estimate for ${p.ref}`, 'See it on your page.') }
    else if (b.what === 'leave') { must(['photos', 'estimated'].includes(p.state), 'Already agreed', 409); run("UPDATE pieces SET state='leave', verdict=?, low=NULL, high=NULL WHERE id=?", str(b.verdict, 'Why leave it', 1500), p.id); notify(p.email, `${p.ref}: better left alone`, 'See why on your page.') }
    else if (b.what === 'received') { must(p.state === 'agreed', 'They have not agreed', 409); run("UPDATE pieces SET state='queue', received=? WHERE id=?", today(), p.id) }
    else if (b.what === 'bench') { must(p.state === 'queue', 'Not in the queue', 409); run("UPDATE pieces SET state='bench' WHERE id=?", p.id); notify(p.email, `${p.ref} is on the bench`, 'We will add photos as we go.') }
    else if (b.what === 'photo') { must(['queue', 'bench'].includes(p.state), 'Not in the workshop', 409); addPhoto(p, p.state === 'queue' ? 'before' : 'work', b) }
    else if (b.what === 'finish') { must(p.state === 'bench', 'Not on the bench', 409); const final = int(b.final, 'Final price', 1, 1e8); must(final <= p.high, 'Over the top of the estimate. Agree a new one with them first.', 409); run("UPDATE pieces SET state='ready', final=? WHERE id=?", final, p.id); notify(p.email, `${p.ref} is ready`, 'Come and collect.') }
    else if (b.what === 'revise') { must(['queue', 'bench'].includes(p.state), 'Not in the workshop', 409); const high = int(b.high, 'New top price', p.high + 1, 1e8); run("UPDATE pieces SET state='estimated', high=?, verdict=? WHERE id=?", high, str(b.verdict, 'What we found', 1500), p.id); notify(p.email, `${p.ref}: we found more`, 'Please look before we carry on.') }
    else { must(b.what === 'collected', 'Unknown action'); must(p.state === 'ready', 'Not ready', 409); run("UPDATE pieces SET state='home', paid=? WHERE id=?", today(), p.id) }
    audit(user.name, `${b.what} ${p.ref}`)
  })
  const own = (token) => { const p = get('SELECT * FROM pieces WHERE token=?', token); must(p, 'Not found', 404); return p }
  const theirs = (p) => ({ workshop: setting('workshop'), currency: setting('currency'), ref: p.ref, piece: p.piece, state: p.state, verdict: p.verdict, low: p.low, high: p.high, weeks: p.weeks, final: p.final, photos: photos(p) })

  route('GET', '/api/public/workshop', 'anyone', () => ({ workshop: setting('workshop'), crafts: CRAFTS }))
  route('POST', '/api/public/pieces', 'anyone', ({ body, req }) => { limit('p:' + req.socket.remoteAddress, 20); return send(body) })
  route('GET', '/api/public/piece/:token', 'anyone', ({ params, req }) => { limit('v:' + req.socket.remoteAddress, 60); return theirs(own(params.token)) })
  route('POST', '/api/public/piece/:token', 'anyone', ({ params, body, req }) => { limit('vw:' + req.socket.remoteAddress, 30); const p = own(params.token); tx(() => { if (body.what === 'photo') { must(['photos', 'estimated'].includes(p.state), 'We have what we need', 409); addPhoto(p, 'sent', body) } else { must(p.state === 'estimated', 'Nothing to answer', 409); must(['agree', 'decline'].includes(body.what), 'Unknown action'); run('UPDATE pieces SET state=? WHERE id=?', body.what === 'decline' ? 'declined' : p.received ? 'queue' : 'agreed', p.id); emit('estimate.answered', { answer: body.what }) } }); return theirs(own(params.token)) })
  route('GET', '/api/bench', 'staff', () => ({ currency: setting('currency'), pieces: all("SELECT id, ref, name, email, piece, craft, story, state, verdict, low, high, weeks, final, received FROM pieces WHERE state NOT IN ('home','declined','leave') ORDER BY CASE state WHEN 'bench' THEN 0 WHEN 'queue' THEN 1 ELSE 2 END, at").map((p) => ({ ...p, photos: get('SELECT COUNT(*) n FROM photos WHERE piece=?', p.id).n })) }))
  route('GET', '/api/pieces/:id/photos', 'staff', ({ params }) => photos(piece(params.id)))
  route('POST', '/api/pieces/:id', 'staff', ({ params, body, user }) => move(params.id, body, user))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'bench_queue', description: 'What is waiting and on the bench. No owner details.', inputSchema: object({}), run: () => all("SELECT ref, piece, craft, state, received, weeks FROM pieces WHERE state IN ('queue','bench','ready') ORDER BY received") })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Holloway Antiques Restoration is running: http://localhost:${await build().listen()}`)
