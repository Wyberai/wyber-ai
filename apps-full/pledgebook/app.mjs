// Pledgebook: fundraising. Campaigns with a public page, one-off and monthly
// pledges, money recorded against them, numbered receipts and donor history.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, story TEXT NOT NULL, goal INTEGER NOT NULL, open INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS donors(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS pledges(id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), donor_id TEXT NOT NULL REFERENCES donors(id), amount INTEGER NOT NULL, monthly INTEGER NOT NULL DEFAULT 0, message TEXT NOT NULL DEFAULT '', anonymous INTEGER NOT NULL DEFAULT 0, next_due TEXT, stopped INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gifts(receipt INTEGER PRIMARY KEY AUTOINCREMENT, pledge_id TEXT NOT NULL REFERENCES pledges(id), amount INTEGER NOT NULL, method TEXT NOT NULL, date TEXT NOT NULL, voided TEXT, token TEXT UNIQUE NOT NULL);
`
const METHODS = ['bank', 'cash', 'card', 'cheque']
export const nextMonth = (d) => { const [y, m, dd] = d.split('-').map(Number); const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m, Math.min(dd, last))).toISOString().slice(0, 10) }

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'pledgebook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3024), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => {
      defaults(run, { charity: 'Open Table Kitchen', currency: 'USD', registration: 'Registered charity 000000' })
      if (process.env.SAMPLE !== 'off') run("INSERT OR IGNORE INTO campaigns VALUES('c1','winter','Winter meals','Three hundred hot meals a week, from November to March.',1500000,1)")
    } })
  const { route, all, get, run, tx, audit, emit, now, limit } = app
  const { setting, notify } = common(app, { editable: ['charity', 'currency', 'registration'] })
  const today = () => isoDay(now())

  const received = 'SELECT COALESCE(SUM(g.amount),0) n FROM gifts g JOIN pledges p ON p.id=g.pledge_id WHERE g.voided IS NULL'
  const campaigns = () => all('SELECT * FROM campaigns ORDER BY open DESC, title').map((c) => ({ ...c, received: get(`${received} AND p.campaign_id=?`, c.id).n, pledged: get('SELECT COALESCE(SUM(amount),0) n FROM pledges WHERE campaign_id=? AND monthly=0 AND stopped=0', c.id).n, donors: get('SELECT COUNT(DISTINCT donor_id) n FROM pledges WHERE campaign_id=?', c.id).n, monthly: get('SELECT COALESCE(SUM(amount),0) n FROM pledges WHERE campaign_id=? AND monthly=1 AND stopped=0', c.id).n }))
  const PLEDGE = 'SELECT p.*, d.name, d.email, c.title campaign, (SELECT COALESCE(SUM(amount),0) FROM gifts g WHERE g.pledge_id=p.id AND g.voided IS NULL) paid FROM pledges p JOIN donors d ON d.id=p.donor_id JOIN campaigns c ON c.id=p.campaign_id'
  const shape = (p) => ({ ...p, state: p.stopped ? 'stopped' : p.monthly ? (p.next_due < today() ? 'overdue' : 'active') : p.paid >= p.amount ? 'received' : p.paid ? 'part paid' : addDays(p.created, 30) < today() ? 'overdue' : 'awaiting' })
  const pledges = (where = '', ...a) => all(`${PLEDGE} ${where} ORDER BY p.created DESC, p.rowid DESC LIMIT 1000`, ...a).map(shape)

  function pledge(b) {
    return tx(() => {
      const c = get('SELECT * FROM campaigns WHERE id=?', String(b.campaignId))
      must(c && c.open, 'That campaign is closed', 409)
      const to = email(b.email)
      let donor = get('SELECT * FROM donors WHERE email=?', to)
      if (!donor) { donor = { id: id() }; run('INSERT INTO donors(id,email,name) VALUES(?,?,?)', donor.id, to, str(b.name, 'Name', 120)) }
      const monthly = b.monthly === true || b.monthly === 'true' ? 1 : 0
      const pid = id()
      run('INSERT INTO pledges(id,campaign_id,donor_id,amount,monthly,message,anonymous,next_due,created) VALUES(?,?,?,?,?,?,?,?,?)', pid, c.id, donor.id, int(b.amount, 'Amount', 100, 1e10), monthly, text(b.message, 300), b.anonymous ? 1 : 0, monthly ? today() : null, today())
      emit('pledge.made', { campaign: c.title, amount: b.amount, monthly: !!monthly })
      return { id: pid }
    })
  }
  // Recording money issues a receipt. A monthly pledge then waits for next month.
  const receive = (pid, b, user) => tx(() => {
    const p = pledges('WHERE p.id=?', pid)[0]
    must(p, 'Pledge not found', 404)
    must(!p.stopped, 'This pledge was stopped', 409)
    const amount = int(b.amount ?? p.amount, 'Amount', 1, 1e10)
    must(p.monthly || p.paid + amount <= p.amount, 'That is more than was pledged; record a new pledge')
    must(METHODS.includes(b.method), 'Choose how it was paid')
    const date = b.date ? day(b.date) : today()
    must(date <= today(), 'The date cannot be in the future')
    const token = id() + id()
    const r = run('INSERT INTO gifts(pledge_id,amount,method,date,token) VALUES(?,?,?,?,?)', p.id, amount, b.method, date, token)
    if (p.monthly) run('UPDATE pledges SET next_due=? WHERE id=?', nextMonth(p.next_due), p.id)
    const receipt = Number(r.lastInsertRowid)
    notify(p.email, `Thank you: receipt ${receipt} from ${setting('charity')}`, `Your receipt: /?receipt=${token}`)
    audit(user.name, `receipt ${receipt}`)
    emit('gift.received', { receipt, amount })
    return { receipt }
  })
  // Receipts are never deleted or renumbered, only voided with a reason.
  const voidGift = (n, reason, user) => tx(() => {
    const g = get('SELECT g.*, p.monthly FROM gifts g JOIN pledges p ON p.id=g.pledge_id WHERE receipt=?', Number(n))
    must(g && !g.voided, 'Receipt not found or already voided', 404)
    run('UPDATE gifts SET voided=? WHERE receipt=?', str(reason, 'A reason', 200), g.receipt)
    audit(user.name, `voided receipt ${g.receipt}`)
  })
  const gifts = () => all('SELECT g.receipt, g.amount, g.method, g.date, g.voided, g.token, d.name, c.title campaign FROM gifts g JOIN pledges p ON p.id=g.pledge_id JOIN donors d ON d.id=p.donor_id JOIN campaigns c ON c.id=p.campaign_id ORDER BY g.receipt DESC LIMIT 1000')

  route('GET', '/api/campaigns', 'staff', campaigns)
  route('POST', '/api/campaigns', 'owner', ({ body }) => { const slug = str(body.slug, 'Web address', 40).toLowerCase(); must(/^[a-z0-9-]+$/.test(slug), 'Use letters, numbers and dashes'); must(!get('SELECT 1 FROM campaigns WHERE slug=?', slug), 'That address is taken', 409); run('INSERT INTO campaigns VALUES(?,?,?,?,?,1)', id(), slug, str(body.title, 'Title', 160), str(body.story, 'Story', 5000), int(body.goal, 'Goal', 100, 1e12)) })
  route('PATCH', '/api/campaigns/:id', 'owner', ({ params, body }) => { must(run('UPDATE campaigns SET open=? WHERE id=?', body.open ? 1 : 0, params.id).changes, 'Campaign not found', 404) })
  route('GET', '/api/pledges', 'staff', () => pledges())
  route('POST', '/api/pledges', 'staff', ({ body }) => pledge(body))
  route('POST', '/api/pledges/:id/gifts', 'staff', ({ params, body, user }) => receive(params.id, body, user))
  route('POST', '/api/pledges/:id/stop', 'staff', ({ params, user }) => { must(run('UPDATE pledges SET stopped=1 WHERE id=?', params.id).changes, 'Pledge not found', 404); audit(user.name, 'stopped a pledge') })
  route('GET', '/api/gifts', 'owner', gifts)
  route('POST', '/api/gifts/:n/void', 'owner', ({ params, body, user }) => voidGift(params.n, body.reason, user))
  route('GET', '/api/donors', 'staff', () => all(`SELECT d.id, d.name, d.email, d.note, COUNT(DISTINCT p.id) pledges, COALESCE(SUM(CASE WHEN g.voided IS NULL THEN g.amount END),0) given, MAX(g.date) last FROM donors d LEFT JOIN pledges p ON p.donor_id=d.id LEFT JOIN gifts g ON g.pledge_id=p.id GROUP BY d.id ORDER BY given DESC`).map((d) => ({ ...d, lapsed: !!d.last && d.last < addDays(today(), -365) })))

  // The public page names only donors who did not ask to be left out.
  route('GET', '/api/public/campaign/:slug', 'anyone', ({ params }) => {
    const c = campaigns().find((x) => x.slug === params.slug)
    must(c, 'No campaign at that address', 404)
    return { charity: setting('charity'), currency: setting('currency'), id: c.id, title: c.title, story: c.story, goal: c.goal, open: !!c.open, received: c.received, donors: c.donors,
      wall: all('SELECT CASE WHEN p.anonymous=1 THEN \'Anonymous\' ELSE d.name END name, p.message, p.monthly FROM pledges p JOIN donors d ON d.id=p.donor_id WHERE p.campaign_id=? AND p.stopped=0 ORDER BY p.rowid DESC LIMIT 20', c.id) }
  })
  route('POST', '/api/public/pledge', 'anyone', ({ body, req }) => { limit('pledge:' + req.socket.remoteAddress, 8); pledge(body); return { ok: true } })
  route('GET', '/api/public/receipt/:token', 'anyone', ({ params }) => { const g = gifts().find((x) => x.token === params.token); must(g, 'No receipt at that link', 404); const { token, ...rest } = g; return { ...rest, charity: setting('charity'), registration: setting('registration'), currency: setting('currency') } })

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push(
    { name: 'campaigns', description: 'Campaigns with money received and pledged, in cents', inputSchema: object({}), run: () => campaigns() },
    { name: 'overdue_pledges', description: 'Pledges promised but not received', inputSchema: object({}), run: () => pledges().filter((p) => p.state === 'overdue') },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Pledgebook is running: http://localhost:${await build().listen()}`)
