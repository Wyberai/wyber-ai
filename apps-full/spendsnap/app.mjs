// Spendsnap: money in the moment. Note a purchase in seconds, sort it into a
// category later, watch each month's budgets, repeat the regular ones, and
// take the whole thing out as a spreadsheet.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS budgets(person TEXT NOT NULL, category TEXT NOT NULL, cents INTEGER NOT NULL, PRIMARY KEY(person, category));
CREATE TABLE IF NOT EXISTS spends(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, cents INTEGER NOT NULL, what TEXT NOT NULL, category TEXT NOT NULL DEFAULT '', reviewed INTEGER NOT NULL DEFAULT 0, repeat INTEGER NOT NULL DEFAULT 0);
`
const stage = (s) => (s.reviewed ? 'reviewed' : s.category ? 'sorted' : 'new')
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'spendsnap', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3205), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { currency: 'USD' }) })
  const { route, all, get, run, tx, emit, now } = app
  const { setting } = common(app, { editable: ['currency'] })
  const today = () => isoDay(now())
  const cats = (pid) => { if (!get('SELECT 1 FROM budgets WHERE person=?', pid)) for (const [c, v] of [['Food', 30000], ['Getting about', 12000], ['Home', 20000], ['Fun', 10000], ['Other', 8000]]) run('INSERT INTO budgets VALUES(?,?,?)', pid, c, v); return all('SELECT category, cents FROM budgets WHERE person=? ORDER BY rowid', pid) }
  const nextMonth = (date) => { const [y, m, d] = date.split('-').map(Number); const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}` }
  // A monthly purchase writes its next copy once that day has arrived.
  const rollOver = (pid) => tx(() => { for (let due = all('SELECT * FROM spends WHERE person=? AND repeat=1', pid); due.length;) { const s = due.pop(), date = nextMonth(s.date); if (date > today()) continue; run('UPDATE spends SET repeat=0 WHERE id=?', s.id); const copy = { ...s, id: id(), date, reviewed: 0 }; run('INSERT INTO spends VALUES(?,?,?,?,?,?,0,1)', copy.id, pid, date, s.cents, s.what, s.category); due.push(copy) } })
  const month = (pid, ym) => { rollOver(pid); const budgets = cats(pid); const rows = all('SELECT * FROM spends WHERE person=? AND date LIKE ? ORDER BY date DESC, rowid DESC', pid, ym + '-%').map((s) => ({ ...s, stage: stage(s) })); const by = budgets.map((b) => { const spent = rows.filter((r) => r.category === b.category).reduce((t, r) => t + r.cents, 0); return { category: b.category, budget: b.cents, spent, left: b.cents - spent } }); const total = rows.reduce((t, r) => t + r.cents, 0); return { month: ym, today: today(), currency: setting('currency'), total, budget: budgets.reduce((t, b) => t + b.cents, 0), unsorted: rows.filter((r) => !r.category).length, categories: by, spends: rows } }
  const known = (pid, c) => { must(!c || cats(pid).some((b) => b.category === c), 'Unknown category'); return c || '' }
  // The same shop usually means the same category.
  const guess = (pid, what) => get("SELECT category FROM spends WHERE person=? AND lower(what)=lower(?) AND category<>'' ORDER BY rowid DESC LIMIT 1", pid, what)?.category ?? ''
  const snap = (pid, b) => { cats(pid); const cents = int(b.cents, 'Amount', 1, 1e8), what = str(b.what, 'What was it', 80), date = b.date ? day(b.date) : today(); must(date <= today() && date >= addDays(today(), -400), 'Check the date'); const category = known(pid, b.category) || guess(pid, what); run('INSERT INTO spends VALUES(?,?,?,?,?,?,0,?)', id(), pid, date, cents, what, category, b.repeat ? 1 : 0); const bud = get('SELECT cents FROM budgets WHERE person=? AND category=?', pid, category); if (bud) { const spent = get('SELECT COALESCE(SUM(cents),0) n FROM spends WHERE person=? AND category=? AND date LIKE ?', pid, category, date.slice(0, 7) + '-%').n; if (spent > bud.cents && spent - cents <= bud.cents) emit('budget.passed', { category }) } return { category } }
  const mine = (pid, sid) => { const s = get('SELECT * FROM spends WHERE id=? AND person=?', String(sid), pid); must(s, 'Not found', 404); return s }

  route('GET', '/api/month', 'staff', ({ user, query }) => month(user.id, /^\d{4}-\d{2}$/.test(query.month ?? '') ? query.month : today().slice(0, 7)))
  route('POST', '/api/spends', 'staff', ({ user, body }) => snap(user.id, body))
  route('POST', '/api/spends/:id', 'staff', ({ user, params, body }) => { const s = mine(user.id, params.id); if (body.reviewed) { must(s.category, 'Sort it first', 409); run('UPDATE spends SET reviewed=1 WHERE id=?', s.id) } else run('UPDATE spends SET category=?, reviewed=0 WHERE id=?', known(user.id, body.category), s.id) })
  route('DELETE', '/api/spends/:id', 'staff', ({ user, params }) => { run('DELETE FROM spends WHERE id=?', mine(user.id, params.id).id) })
  route('POST', '/api/budgets', 'staff', ({ user, body }) => { cats(user.id); run('INSERT INTO budgets VALUES(?,?,?) ON CONFLICT(person,category) DO UPDATE SET cents=excluded.cents', user.id, str(body.category, 'Category', 30), int(body.cents, 'Budget', 0, 1e9)) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'what', 'category', 'amount'], ...all('SELECT date, what, category, cents FROM spends WHERE person=? ORDER BY date', user.id).map((s) => [s.date, s.what, s.category, (s.cents / 100).toFixed(2)])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const owner = () => get("SELECT id FROM users WHERE role='owner'")?.id
  tools.push(
    { name: 'month_spending', description: 'The owner’s spending and budgets for a month (YYYY-MM)', inputSchema: object({ month: { type: 'string' } }), run: ({ month: m }) => { const r = month(owner(), /^\d{4}-\d{2}$/.test(m ?? '') ? m : today().slice(0, 7)); return { total: r.total / 100, unsorted: r.unsorted, categories: r.categories.map((c) => ({ category: c.category, budget: c.budget / 100, spent: c.spent / 100 })) } } },
    { name: 'note_purchase', description: 'Record a purchase for the owner', inputSchema: object({ what: { type: 'string' }, amount: { type: 'number' } }, ['what', 'amount']), run: ({ what, amount }) => snap(owner(), { what, cents: Math.round(Number(amount) * 100) }) },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Spendsnap is running: http://localhost:${await build().listen()}`)
