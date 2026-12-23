// Routes most team apps need: settings, people, and the message outbox.
import { must, str } from './server.mjs'

export const COMMON_SCHEMA = `
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS outbox(n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL);
`
export const defaults = (run, values) => { for (const [k, v] of Object.entries(values)) run('INSERT OR IGNORE INTO settings VALUES(?,?)', k, String(v)) }
export const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const addDays = (date, n) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDay(d) }

export function common(app, { editable = [], onRemove } = {}) {
  const { route, all, get, run, tx, audit, now, addUser } = app
  const setting = (key) => get('SELECT value FROM settings WHERE key=?', key)?.value
  const settings = () => Object.fromEntries(all('SELECT * FROM settings').map((r) => [r.key, r.value]))
  // Messages are recorded, not sent, until an email provider is connected.
  const notify = (to, subject, body) => run('INSERT INTO outbox(at, recipient, subject, body) VALUES(?,?,?,?)', now().getTime(), to, subject, body)

  route('GET', '/api/settings', 'staff', settings)
  route('PATCH', '/api/settings', 'owner', ({ body }) => {
    for (const key of editable) {
      if (body[key] === undefined) continue
      if (key === 'currency') must(/^[A-Z]{3}$/.test(body[key]), 'Currency is a three-letter code')
      run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, str(body[key], key, 300))
    }
  })
  route('GET', '/api/people', 'staff', () => all('SELECT id, name, role FROM users WHERE active=1 ORDER BY name'))
  route('POST', '/api/people', 'owner', ({ body, user }) => { const id = addUser({ ...body, role: 'staff' }); audit(user.name, `added ${body.name}`); return { id } })
  route('DELETE', '/api/people/:id', 'owner', ({ params, user }) => tx(() => {
    const p = get("SELECT * FROM users WHERE id=? AND role='staff' AND active=1", params.id)
    must(p, 'Person not found', 404)
    onRemove?.(p.id)
    run('UPDATE users SET active=0 WHERE id=?', p.id)
    run('DELETE FROM sessions WHERE user_id=?', p.id)
    audit(user.name, `removed ${p.name}`)
  }))
  route('GET', '/api/outbox', 'owner', () => all('SELECT at, recipient, subject, body FROM outbox ORDER BY n DESC LIMIT 200'))
  return { setting, settings, notify }
}
