// Dealtide: a sales pipeline. Companies, contacts, deals, follow-ups, forecast.
// Money is held in whole cents. Reps change their own deals; the owner changes any.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day, email, Fail } from '../_kit/server.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = `
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stages(id TEXT PRIMARY KEY, name TEXT NOT NULL, position INTEGER NOT NULL, chance INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS companies(id TEXT PRIMARY KEY, name TEXT NOT NULL, website TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS contacts(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', company_id TEXT REFERENCES companies(id) ON DELETE SET NULL);
CREATE TABLE IF NOT EXISTS deals(id TEXT PRIMARY KEY, title TEXT NOT NULL, value INTEGER NOT NULL, stage_id TEXT NOT NULL REFERENCES stages(id), status TEXT NOT NULL DEFAULT 'open', lost_reason TEXT NOT NULL DEFAULT '',
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL, contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL, owner_id TEXT, source TEXT NOT NULL DEFAULT '', close_date TEXT NOT NULL, position REAL NOT NULL, stage_since INTEGER NOT NULL, created INTEGER NOT NULL, closed INTEGER);
CREATE TABLE IF NOT EXISTS activities(id TEXT PRIMARY KEY, deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE, kind TEXT NOT NULL, body TEXT NOT NULL, due TEXT, done INTEGER NOT NULL DEFAULT 0, who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS activities_deal ON activities(deal_id);
`
const KINDS = ['note', 'call', 'meeting', 'email', 'task']

function seed({ run, now }) {
  run("INSERT OR IGNORE INTO settings VALUES('company','Harbourline Studio')")
  run("INSERT OR IGNORE INTO settings VALUES('currency','USD')")
  const stages = [['lead', 'New lead', 10], ['talk', 'In talks', 30], ['prop', 'Proposal sent', 60], ['nego', 'Negotiating', 80]]
  stages.forEach(([sid, name, chance], i) => run('INSERT OR IGNORE INTO stages VALUES(?,?,?,?)', sid, name, i, chance))
  if (process.env.SAMPLE === 'off') return
  const sample = [['Juniper Foods', 'Asha Rao', 'Website rebuild', 1850000, 'prop', 'Referral'], ['Northpier Logistics', 'Tom Becker', 'Fleet portal', 4200000, 'talk', 'Event'], ['Saltmarsh Hotels', 'Lina Haddad', 'Booking redesign', 960000, 'lead', 'Website'],
    ['Quill & Co', 'Marco Silva', 'Annual retainer', 2400000, 'nego', 'Referral'], ['Brightfield Schools', 'Nora Kim', 'Parent app', 3100000, 'lead', 'Outbound']]
  sample.forEach(([company, person, title, value, stage, source], i) => {
    const t = now().getTime(), cid = 'co' + i, pid = 'ct' + i
    run('INSERT OR IGNORE INTO companies(id,name) VALUES(?,?)', cid, company)
    run('INSERT OR IGNORE INTO contacts(id,name,email,company_id) VALUES(?,?,?,?)', pid, person, person.toLowerCase().replace(' ', '.') + '@example.test', cid)
    const close = new Date(t + (20 + i * 11) * 864e5).toISOString().slice(0, 10)
    run('INSERT OR IGNORE INTO deals(id,title,value,stage_id,company_id,contact_id,source,close_date,position,stage_since,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)', 'd' + i, title, value, stage, cid, pid, source, close, i, t, t)
  })
}

export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'dealtide', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, seed, port: options.port ?? Number(process.env.PORT || 3001), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools })
  const { route, all, get, run, tx, audit, emit, now, addUser, limit } = app
  const today = () => { const d = now(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const setting = (k) => get('SELECT value FROM settings WHERE key=?', k)?.value

  const DEAL = `SELECT d.id, d.title, d.value, d.stage_id stageId, d.status, d.lost_reason lostReason, d.company_id companyId, d.contact_id contactId, d.owner_id ownerId, d.source, d.close_date closeDate, d.position, d.stage_since stageSince, d.created, d.closed,
    c.name company, p.name contact, p.email contactEmail, u.name owner,
    (SELECT MIN(due) FROM activities a WHERE a.deal_id=d.id AND a.kind='task' AND a.done=0) nextDue
    FROM deals d LEFT JOIN companies c ON c.id=d.company_id LEFT JOIN contacts p ON p.id=d.contact_id LEFT JOIN users u ON u.id=d.owner_id`
  const deal = (did) => { const d = get(`${DEAL} WHERE d.id=?`, did); must(d, 'Deal not found', 404); return d }
  const mayEdit = (d, user) => must(user.role === 'owner' || !d.ownerId || d.ownerId === user.id, 'That deal belongs to someone else', 403)
  const known = (table, value) => (value ? (must(get(`SELECT 1 FROM ${table} WHERE id=?`, String(value)), 'That record no longer exists', 404), String(value)) : null)
  const last = (stageId) => (get('SELECT MAX(position) p FROM deals WHERE stage_id=?', stageId).p ?? 0) + 1

  // Typing a new company or person name creates it; an existing one is reused.
  function company(name) {
    name = String(name ?? '').trim()
    if (!name) return null
    const old = get('SELECT id FROM companies WHERE lower(name)=lower(?)', name)
    if (old) return old.id
    const cid = id()
    run('INSERT INTO companies(id,name) VALUES(?,?)', cid, str(name, 'Company', 120))
    return cid
  }
  function contact(name, mail, companyId) {
    name = String(name ?? '').trim()
    mail = mail ? email(mail) : ''
    if (!name && !mail) return null
    const old = mail ? get('SELECT id FROM contacts WHERE email=?', mail) : get("SELECT id FROM contacts WHERE lower(name)=lower(?) AND COALESCE(company_id,'')=?", name, companyId ?? '')
    if (old) return old.id
    const pid = id()
    run('INSERT INTO contacts(id,name,email,company_id) VALUES(?,?,?,?)', pid, str(name || mail, 'Contact', 120), mail, companyId)
    return pid
  }

  function createDeal(input, user) {
    const did = tx(() => {
      const companyId = company(input.company)
      const stageId = input.stageId ? known('stages', input.stageId) : get('SELECT id FROM stages ORDER BY position LIMIT 1').id
      const t = now().getTime(), newId = id()
      run('INSERT INTO deals(id,title,value,stage_id,company_id,contact_id,owner_id,source,close_date,position,stage_since,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        newId, str(input.title, 'Title', 140), int(input.value ?? 0, 'Value', 0, 100_000_000_000), stageId, companyId, contact(input.contact, input.email, companyId),
        input.ownerId ? known('users', input.ownerId) : user?.viaKey ? null : user?.id ?? null, text(input.source, 60), input.closeDate ? day(input.closeDate) : new Date(t + 30 * 864e5).toISOString().slice(0, 10), last(stageId), t, t)
      return newId
    })
    const d = deal(did)
    audit(user?.name ?? 'web form', `added deal ${d.title}`)
    emit('deal.created', d)
    return d
  }

  function changeDeal(did, body, user) {
    const d = deal(did)
    mayEdit(d, user)
    tx(() => {
      if (body.stageId !== undefined || body.before !== undefined) {
        must(d.status === 'open', 'Reopen the deal before moving it', 409)
        const stageId = body.stageId ? known('stages', body.stageId) : d.stageId
        let position = last(stageId)
        if (body.before) {
          const next = get('SELECT position FROM deals WHERE id=? AND stage_id=?', String(body.before), stageId)
          if (next) position = (next.position + (get('SELECT MAX(position) p FROM deals WHERE stage_id=? AND position<?', stageId, next.position).p ?? next.position - 1)) / 2
        }
        run('UPDATE deals SET stage_id=?, position=?, stage_since=? WHERE id=?', stageId, position, stageId === d.stageId ? d.stageSince : now().getTime(), d.id)
      }
      if (body.status !== undefined) {
        must(['open', 'won', 'lost'].includes(body.status), 'Status is open, won or lost')
        const reason = body.status === 'lost' ? str(body.lostReason, 'A reason') : ''
        run('UPDATE deals SET status=?, lost_reason=?, closed=? WHERE id=?', body.status, reason, body.status === 'open' ? null : now().getTime(), d.id)
      }
      if (body.title !== undefined) run('UPDATE deals SET title=? WHERE id=?', str(body.title, 'Title', 140), d.id)
      if (body.value !== undefined) run('UPDATE deals SET value=? WHERE id=?', int(body.value, 'Value', 0, 100_000_000_000), d.id)
      if (body.closeDate !== undefined) run('UPDATE deals SET close_date=? WHERE id=?', day(body.closeDate), d.id)
      if (body.ownerId !== undefined) run('UPDATE deals SET owner_id=? WHERE id=?', known('users', body.ownerId), d.id)
    })
    const after = deal(did)
    if (after.status !== d.status) { audit(user.name, `${after.title}: ${d.status} to ${after.status}`); emit('deal.' + (after.status === 'open' ? 'reopened' : after.status), after) }
    else if (after.stageId !== d.stageId) { audit(user.name, `moved ${after.title}`); emit('deal.moved', after) }
    return after
  }

  function addActivity(did, body, who) {
    deal(did)
    const kind = KINDS.includes(body.kind) ? body.kind : 'note'
    const due = kind === 'task' ? day(body.due || today()) : null
    const aid = id()
    run('INSERT INTO activities(id,deal_id,kind,body,due,who,at) VALUES(?,?,?,?,?,?,?)', aid, did, kind, str(body.body, 'Text', 2000), due, who, now().getTime())
    return { id: aid }
  }

  function forecast() {
    const open = all(`SELECT d.value, d.close_date closeDate, s.chance, s.name stage, s.position, COALESCE(u.name,'Unassigned') owner FROM deals d JOIN stages s ON s.id=d.stage_id LEFT JOIN users u ON u.id=d.owner_id WHERE d.status='open'`)
    const closed = all("SELECT status, value, source, lost_reason reason, created, closed FROM deals WHERE status<>'open'")
    const won = closed.filter((d) => d.status === 'won')
    const sum = (list, f = (x) => x.value) => list.reduce((n, x) => n + f(x), 0)
    const group = (list, key) => Object.values(list.reduce((m, x) => { const k = x[key] || 'Not recorded'; m[k] ??= { name: k, count: 0, value: 0, weighted: 0 }; m[k].count++; m[k].value += x.value; m[k].weighted += Math.round((x.value * (x.chance ?? 100)) / 100); return m }, {}))
    return {
      openValue: sum(open), weighted: Math.round(sum(open, (x) => (x.value * x.chance) / 100)), openCount: open.length,
      wonValue: sum(won), winRate: closed.length ? Math.round((won.length / closed.length) * 100) : null,
      daysToWin: won.length ? Math.round(sum(won, (x) => (x.closed - x.created) / 864e5) / won.length) : null,
      byStage: group(open, 'stage'), byOwner: group(open, 'owner'),
      byMonth: group(open.map((x) => ({ ...x, month: x.closeDate.slice(0, 7) })), 'month').sort((a, b) => a.name.localeCompare(b.name)),
      lostReasons: group(closed.filter((d) => d.status === 'lost'), 'reason'), wonBySource: group(won, 'source'),
    }
  }

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, n = { type: 'integer' }
  tools.push(
    { name: 'list_deals', description: 'Deals, optionally filtered by status (open, won, lost). Values are in cents.', inputSchema: object({ status: s }), run: (a) => all(`${DEAL} ${a.status ? 'WHERE d.status=?' : ''} ORDER BY d.value DESC LIMIT 500`, ...(a.status ? [String(a.status)] : [])) },
    { name: 'create_deal', description: 'Add a deal. value is in cents.', inputSchema: object({ title: s, value: n, company: s, contact: s, email: s, closeDate: s, source: s }, ['title']), run: (a, _, user) => createDeal(a, user) },
    { name: 'move_deal', description: 'Change stage or mark won or lost', inputSchema: object({ id: s, stageId: s, status: s, lostReason: s }, ['id']), run: (a, _, user) => changeDeal(a.id, a, user) },
    { name: 'add_activity', description: 'Log a note, call, meeting, email or task on a deal', inputSchema: object({ dealId: s, kind: s, body: s, due: s }, ['dealId', 'body']), run: (a, _, user) => addActivity(a.dealId, a, user.name) },
    { name: 'forecast', description: 'Pipeline totals and win rate', inputSchema: object({}), run: () => forecast() },
  )

  route('GET', '/api/board', 'staff', () => ({
    company: setting('company'), currency: setting('currency'), today: today(),
    stages: all('SELECT id, name, position, chance FROM stages ORDER BY position'),
    deals: all(`${DEAL} WHERE d.status='open' OR d.closed>? ORDER BY d.position`, now().getTime() - 90 * 864e5),
    people: all('SELECT id, name, role FROM users WHERE active=1 ORDER BY name'),
    companies: all('SELECT id, name FROM companies ORDER BY name'),
  }))
  route('POST', '/api/deals', 'staff', ({ body, user }) => createDeal(body, user))
  route('GET', '/api/deals/:id', 'staff', ({ params }) => ({ ...deal(params.id), activities: all('SELECT id,kind,body,due,done,who,at FROM activities WHERE deal_id=? ORDER BY at DESC', params.id) }))
  route('PATCH', '/api/deals/:id', 'staff', ({ params, body, user }) => changeDeal(params.id, body, user))
  route('DELETE', '/api/deals/:id', 'owner', ({ params, user }) => { const d = deal(params.id); run('DELETE FROM deals WHERE id=?', d.id); audit(user.name, `deleted deal ${d.title}`) })
  route('POST', '/api/deals/:id/activities', 'staff', ({ params, body, user }) => addActivity(params.id, body, user.name))
  route('PATCH', '/api/activities/:id', 'staff', ({ params, body }) => { run('UPDATE activities SET done=? WHERE id=?', body.done ? 1 : 0, params.id) })
  route('GET', '/api/tasks', 'staff', ({ user }) => all(`SELECT a.id, a.body, a.due, a.deal_id dealId, d.title deal, c.name company FROM activities a JOIN deals d ON d.id=a.deal_id LEFT JOIN companies c ON c.id=d.company_id
    WHERE a.kind='task' AND a.done=0 AND d.status='open' AND (?='owner' OR d.owner_id IS NULL OR d.owner_id=?) ORDER BY a.due`, user.role, user.id))

  route('GET', '/api/contacts', 'staff', () => all(`SELECT p.id, p.name, p.email, p.phone, p.title, c.name company, (SELECT COUNT(*) FROM deals d WHERE d.contact_id=p.id AND d.status='open') openDeals
    FROM contacts p LEFT JOIN companies c ON c.id=p.company_id ORDER BY p.name LIMIT 2000`))
  route('POST', '/api/contacts', 'staff', ({ body }) => tx(() => ({ id: contact(str(body.name, 'Name'), body.email, company(body.company)) })))
  route('PATCH', '/api/contacts/:id', 'staff', ({ params, body }) => tx(() => {
    must(get('SELECT 1 FROM contacts WHERE id=?', params.id), 'Contact not found', 404)
    run('UPDATE contacts SET name=?, email=?, phone=?, title=?, company_id=? WHERE id=?', str(body.name, 'Name'), body.email ? email(body.email) : '', text(body.phone, 40), text(body.title, 80), company(body.company), params.id)
  }))
  route('DELETE', '/api/contacts/:id', 'owner', ({ params }) => { run('DELETE FROM contacts WHERE id=?', params.id) })
  // Rows arrive already split into columns by the page; each one is checked here.
  route('POST', '/api/import', 'staff', ({ body }) => {
    must(Array.isArray(body.rows) && body.rows.length <= 2000, 'Send up to 2,000 rows at a time')
    let added = 0, skipped = 0
    tx(() => {
      for (const r of body.rows) {
        const before = get('SELECT COUNT(*) n FROM contacts').n
        try { contact(r.name, r.email, company(r.company)) } catch (e) { if (!(e instanceof Fail)) throw e }
        get('SELECT COUNT(*) n FROM contacts').n > before ? added++ : skipped++
      }
    })
    return { added, skipped }
  })

  route('GET', '/api/forecast', 'staff', () => forecast())
  route('PATCH', '/api/stages/:id', 'owner', ({ params, body }) => { run('UPDATE stages SET name=?, chance=? WHERE id=?', str(body.name, 'Name', 40), int(body.chance, 'Chance', 0, 100), params.id) })
  route('POST', '/api/stages', 'owner', ({ body }) => {
    run('INSERT INTO stages VALUES(?,?,?,?)', id(), str(body.name, 'Name', 40), (get('SELECT MAX(position) p FROM stages').p ?? 0) + 1, int(body.chance ?? 50, 'Chance', 0, 100))
  })
  route('DELETE', '/api/stages/:id', 'owner', ({ params }) => {
    must(!get('SELECT 1 FROM deals WHERE stage_id=?', params.id), 'Move the deals out of this stage first', 409)
    must(get('SELECT COUNT(*) n FROM stages').n > 1, 'Keep at least one stage', 409)
    run('DELETE FROM stages WHERE id=?', params.id)
  })
  route('POST', '/api/people', 'owner', ({ body, user }) => { addUser({ ...body, role: 'staff' }); audit(user.name, `added ${body.name}`) })
  route('DELETE', '/api/people/:id', 'owner', ({ params, user }) => tx(() => {
    const p = get("SELECT * FROM users WHERE id=? AND role='staff' AND active=1", params.id)
    must(p, 'Person not found', 404)
    run('UPDATE users SET active=0 WHERE id=?', p.id)
    run('DELETE FROM sessions WHERE user_id=?', p.id)
    run("UPDATE deals SET owner_id=NULL WHERE owner_id=? AND status='open'", p.id)
    audit(user.name, `removed ${p.name}`)
  }))
  route('PATCH', '/api/settings', 'owner', ({ body }) => {
    const company_ = str(body.company, 'Company name', 80)
    must(/^[A-Z]{3}$/.test(body.currency ?? ''), 'Currency is a three-letter code')
    run("UPDATE settings SET value=? WHERE key='company'", company_)
    run("UPDATE settings SET value=? WHERE key='currency'", body.currency)
  })

  // The enquiry form for the owner's own website. It adds an unassigned lead.
  route('POST', '/api/public/lead', 'anyone', ({ body, req }) => {
    limit('lead:' + req.socket.remoteAddress, 5)
    if (body.website) return { ok: true } // a field people never see; only bots fill it
    const name = str(body.name, 'Name', 120), mail = email(body.email)
    const d = createDeal({ title: `Enquiry from ${name}`, company: text(body.company, 120), contact: name, email: mail, source: 'Website form', value: 0 }, null)
    if (body.message) addActivity(d.id, { kind: 'note', body: text(body.message) }, name)
    addActivity(d.id, { kind: 'task', body: `Reply to ${name}`, due: today() }, 'Dealtide')
    return { ok: true }
  })

  return { ...app, createDeal, forecast }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = build()
  const port = await app.listen()
  console.log(`Dealtide is running: http://localhost:${port}   Enquiry form: http://localhost:${port}/?enquire`)
}
