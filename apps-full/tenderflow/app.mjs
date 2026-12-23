// Tenderflow: bids. A go or no-go score, questions with word limits and owners,
// reusable answers, priced lines with margin, submission gate and win rate.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS bids(id TEXT PRIMARY KEY, title TEXT NOT NULL, buyer TEXT NOT NULL, deadline TEXT NOT NULL, value INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT 'qualifying', fit INTEGER NOT NULL DEFAULT 0, scores TEXT NOT NULL DEFAULT '{}', reason TEXT NOT NULL DEFAULT '', submitted TEXT, outcome_at TEXT);
CREATE TABLE IF NOT EXISTS questions(id TEXT PRIMARY KEY, bid_id TEXT NOT NULL REFERENCES bids(id), no INTEGER NOT NULL, question TEXT NOT NULL, limit_words INTEGER NOT NULL, weight INTEGER NOT NULL, owner_id TEXT, answer TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open');
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, bid_id TEXT NOT NULL REFERENCES bids(id), item TEXT NOT NULL, qty INTEGER NOT NULL, cost INTEGER NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS library(id TEXT PRIMARY KEY, title TEXT NOT NULL, answer TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0);
`
export const CRITERIA = ['We know this buyer', 'We can deliver it well', 'The price can work', 'We have time to write it', 'We can show evidence']
const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0)
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tenderflow', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3052), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { company: 'Fernway Group', currency: 'USD', threshold: '60', minMargin: '15' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['company', 'currency', 'threshold', 'minMargin'] })
  const today = () => isoDay(now())

  const bid = (b) => { const x = get('SELECT * FROM bids WHERE id=?', String(b)); must(x, 'Bid not found', 404); return x }
  const live = (b) => { const x = bid(b); must(['writing', 'review'].includes(x.stage), 'This bid is not being written', 409); return x }
  const question = (q) => { const x = get('SELECT * FROM questions WHERE id=?', String(q)); must(x, 'Question not found', 404); return x }
  const questions = (b) => all('SELECT q.*, u.name owner FROM questions q LEFT JOIN users u ON u.id=q.owner_id WHERE bid_id=? ORDER BY no', b).map((q) => ({ ...q, words: words(q.answer), over: words(q.answer) > q.limit_words }))
  const price = (b) => { const l = all('SELECT * FROM lines WHERE bid_id=? ORDER BY rowid', b); const total = l.reduce((n, x) => n + x.qty * x.price, 0), cost = l.reduce((n, x) => n + x.qty * x.cost, 0); return { lines: l, total, cost, margin: total ? Math.round((total - cost) / total * 1000) / 10 : 0 } }
  const problems = (b) => {
    const q = questions(b.id), p = price(b.id), out = []
    if (!q.length) out.push('No questions recorded')
    for (const x of q) { if (x.status !== 'approved') out.push(`Question ${x.no} is not approved`); if (x.over) out.push(`Question ${x.no} is over its limit`) }
    if (!p.total) out.push('No price')
    else if (p.margin < Number(setting('minMargin'))) out.push(`Margin ${p.margin}% is below ${setting('minMargin')}%`)
    if (b.deadline < today()) out.push('The deadline has passed')
    return out
  }
  const shape = (b) => { const q = questions(b.id); const total = q.reduce((n, x) => n + x.weight, 0); return { ...b, scores: JSON.parse(b.scores), days: Math.round((new Date(b.deadline) - new Date(today())) / 864e5), questions: q.length, ready: total ? Math.round(q.filter((x) => x.status === 'approved').reduce((n, x) => n + x.weight, 0) / total * 100) : 0 } }
  const bids = () => all("SELECT * FROM bids ORDER BY stage IN ('won','lost','declined'), deadline").map(shape)
  const full = (b) => { const x = bid(b); return { ...shape(x), items: questions(x.id), pricing: price(x.id), problems: ['writing', 'review'].includes(x.stage) ? problems(x) : [] } }

  const qualify = (bidId, scores, user) => tx(() => {
    const b = bid(bidId)
    must(b.stage === 'qualifying', 'Already decided', 409)
    const clean = Object.fromEntries(CRITERIA.map((c) => [c, int(scores?.[c], c, 0, 5)]))
    const fit = Math.round(Object.values(clean).reduce((a, x) => a + x, 0) / (CRITERIA.length * 5) * 100)
    run('UPDATE bids SET scores=?, fit=? WHERE id=?', JSON.stringify(clean), fit, b.id)
    audit(user.name, `scored ${b.title} ${fit}%`)
    return { fit }
  })
  // Below the threshold someone has to say why it is worth bidding anyway.
  const decide = (bidId, b, user) => tx(() => {
    const x = bid(bidId)
    must(x.stage === 'qualifying', 'Already decided', 409)
    must(x.scores !== '{}', 'Score it first', 409)
    const reason = text(b.reason, 500)
    if (b.go) { must(x.fit >= Number(setting('threshold')) || reason, `Fit is ${x.fit}%: give a reason to bid anyway`, 409); run("UPDATE bids SET stage='writing', reason=? WHERE id=?", reason, x.id) }
    else { must(reason, 'Say why not'); run("UPDATE bids SET stage='declined', reason=?, outcome_at=? WHERE id=?", reason, today(), x.id) }
    audit(user.name, `${b.go ? 'bidding for' : 'declined'} ${x.title}`)
  })
  const answer = (qid, b, user) => tx(() => {
    const q = question(qid); const x = live(q.bid_id)
    const body = b.answer != null ? text(b.answer, 50_000) : q.answer
    let status = body !== q.answer ? (body.trim() ? 'drafted' : 'open') : q.status
    if (b.approve) {
      must(user.role === 'owner', 'The bid lead approves answers', 403)
      must(body.trim(), 'Nothing to approve')
      must(words(body) <= q.limit_words, `Over the limit by ${words(body) - q.limit_words} words`, 409)
      status = 'approved'
    }
    run('UPDATE questions SET answer=?, status=?, owner_id=? WHERE id=?', body, status, b.take ? user.id : q.owner_id, q.id)
    run("UPDATE bids SET stage=CASE WHEN EXISTS(SELECT 1 FROM questions WHERE bid_id=? AND status<>'approved') THEN 'writing' ELSE 'review' END WHERE id=?", x.id, x.id)
  })
  const submit = (bidId, user) => tx(() => {
    const b = live(bidId)
    const p = problems(b)
    must(!p.length, p[0], 409)
    run("UPDATE bids SET stage='submitted', submitted=?, value=? WHERE id=?", today(), price(b.id).total, b.id)
    audit(user.name, `submitted ${b.title}`)
    emit('bid.submitted', { title: b.title })
  })
  const outcome = (bidId, b) => tx(() => {
    const x = bid(bidId)
    must(x.stage === 'submitted', 'Nothing awaiting a result', 409)
    must(['won', 'lost'].includes(b.outcome), 'Won or lost')
    run('UPDATE bids SET stage=?, reason=?, outcome_at=? WHERE id=?', b.outcome, str(b.reason, 'What did the buyer say?', 500), today(), x.id)
    emit('bid.' + b.outcome, { title: x.title, value: x.value })
  })
  const record = () => { const r = get("SELECT COALESCE(SUM(stage='won'),0) won, COALESCE(SUM(stage='lost'),0) lost, COALESCE(SUM(CASE WHEN stage='won' THEN value END),0) value, COALESCE(SUM(CASE WHEN stage='submitted' THEN value END),0) pending FROM bids"); return { ...r, rate: r.won + r.lost ? Math.round(r.won / (r.won + r.lost) * 100) : null } }

  route('GET', '/api/bids', 'staff', () => ({ criteria: CRITERIA, record: record(), bids: bids() }))
  route('GET', '/api/bids/:id', 'staff', ({ params }) => full(params.id))
  route('POST', '/api/bids', 'owner', ({ body }) => { const bid_ = id(); const d = day(body.deadline); must(d >= today(), 'The deadline has passed'); run('INSERT INTO bids(id,title,buyer,deadline,value) VALUES(?,?,?,?,?)', bid_, str(body.title, 'Title', 160), str(body.buyer, 'Buyer', 120), d, int(body.value, 'Estimated value', 0, 1e12)); return { id: bid_ } })
  route('POST', '/api/bids/:id/score', 'staff', ({ params, body, user }) => qualify(params.id, body.scores, user))
  route('POST', '/api/bids/:id/decide', 'owner', ({ params, body, user }) => decide(params.id, body, user))
  route('POST', '/api/bids/:id/questions', 'staff', ({ params, body }) => tx(() => { const b = live(params.id); run('INSERT INTO questions(id,bid_id,no,question,limit_words,weight) VALUES(?,?,?,?,?,?)', id(), b.id, get('SELECT COALESCE(MAX(no),0)+1 n FROM questions WHERE bid_id=?', b.id).n, str(body.question, 'Question', 1000), int(body.limit, 'Word limit', 10, 20000), int(body.weight, 'Weighting', 1, 100)); run("UPDATE bids SET stage='writing' WHERE id=?", b.id) }))
  route('POST', '/api/questions/:id', 'staff', ({ params, body, user }) => answer(params.id, body, user))
  route('POST', '/api/bids/:id/lines', 'staff', ({ params, body }) => { const b = live(params.id); run('INSERT INTO lines VALUES(?,?,?,?,?,?)', id(), b.id, str(body.item, 'Item', 160), int(body.qty, 'Quantity', 1, 1e6), int(body.cost, 'Cost', 0, 1e11), int(body.price, 'Price', 0, 1e11)) })
  route('DELETE', '/api/lines/:id', 'staff', ({ params }) => { const l = get('SELECT * FROM lines WHERE id=?', params.id); must(l, 'Line not found', 404); live(l.bid_id); run('DELETE FROM lines WHERE id=?', l.id) })
  route('POST', '/api/bids/:id/submit', 'owner', ({ params, user }) => submit(params.id, user))
  route('POST', '/api/bids/:id/outcome', 'owner', ({ params, body }) => outcome(params.id, body))
  route('GET', '/api/library', 'staff', () => all('SELECT * FROM library ORDER BY used DESC, title'))
  route('POST', '/api/library', 'staff', ({ body }) => { run('INSERT INTO library(id,title,answer) VALUES(?,?,?)', id(), str(body.title, 'Title', 160), str(body.answer, 'Answer', 50_000)) })
  route('POST', '/api/questions/:id/use', 'staff', ({ params, body, user }) => { const item = get('SELECT * FROM library WHERE id=?', String(body.libraryId)); must(item, 'Not in the library', 404); answer(params.id, { answer: item.answer }, user); run('UPDATE library SET used=used+1 WHERE id=?', item.id) })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }
  tools.push(
    { name: 'bids', description: 'Bids with deadline, fit score, readiness and win rate', inputSchema: object({}), run: () => ({ record: record(), bids: bids() }) },
    { name: 'bid', description: 'One bid with questions, answers, pricing and what blocks submission', inputSchema: object({ bidId: s }, ['bidId']), run: (a) => full(a.bidId) },
    { name: 'library', description: 'Reusable answers', inputSchema: object({}), run: () => all('SELECT * FROM library') },
    { name: 'draft_answer', description: 'Save a draft answer to a question (a person approves it)', inputSchema: object({ questionId: s, answer: s }, ['questionId', 'answer']), run: (a, _c, user) => { answer(a.questionId, { answer: a.answer }, user); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tenderflow is running: http://localhost:${await build().listen()}`)
