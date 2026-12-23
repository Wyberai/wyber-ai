// Tarot Notebook: cards drawn and reflections. Draw from a full 78-card deck in a
// spread, write what it brings up, come back to it later, and see which cards and
// suits keep turning up. A notebook for reflection, not prediction.
import { randomInt } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, text } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS draws(id TEXT PRIMARY KEY, person TEXT NOT NULL, date TEXT NOT NULL, at INTEGER NOT NULL, spread TEXT NOT NULL, question TEXT NOT NULL, cards TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', later TEXT NOT NULL DEFAULT '');
`
const MAJOR = [['The Fool', 'beginnings'], ['The Magician', 'making it happen'], ['The High Priestess', 'quiet knowing'], ['The Empress', 'nurture'], ['The Emperor', 'structure'], ['The Hierophant', 'tradition'], ['The Lovers', 'a real choice'], ['The Chariot', 'drive'], ['Strength', 'gentle courage'], ['The Hermit', 'stepping back'], ['Wheel of Fortune', 'change turning'], ['Justice', 'fairness'], ['The Hanged Man', 'another angle'], ['Death', 'an ending that clears space'], ['Temperance', 'balance'], ['The Devil', 'what holds you'], ['The Tower', 'sudden truth'], ['The Star', 'hope'], ['The Moon', 'uncertainty'], ['The Sun', 'warmth'], ['Judgement', 'a call to answer'], ['The World', 'completion']]
const SUITS = { Wands: 'energy', Cups: 'feeling', Swords: 'thought', Pentacles: 'the practical' }
const RANKS = [['Ace', 'a seed'], ['Two', 'a pairing'], ['Three', 'growth'], ['Four', 'steadiness'], ['Five', 'friction'], ['Six', 'ease returning'], ['Seven', 'a test'], ['Eight', 'effort'], ['Nine', 'nearly there'], ['Ten', 'the full weight'], ['Page', 'curiosity'], ['Knight', 'pursuit'], ['Queen', 'care'], ['King', 'command']]
export const DECK = [...MAJOR.map(([name, idea]) => ({ name, suit: 'Major', prompt: `Where is ${idea} in this?` })), ...Object.entries(SUITS).flatMap(([suit, realm]) => RANKS.map(([rank, idea]) => ({ name: `${rank} of ${suit}`, suit, prompt: `Where is ${idea} in ${realm} for you?` })))]
const SPREADS = { one: ['Today'], three: ['Behind', 'Now', 'Ahead of you'], choice: ['The situation', 'One way', 'The other way'] }
// Cards leave the deck as they are drawn; each may land reversed.
export function deal(count, random = randomInt) {
  const left = [...DECK]
  return Array.from({ length: count }, () => ({ ...left.splice(random(left.length), 1)[0], reversed: random(2) === 1 }))
}
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'tarot-notebook', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3295), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools, seed: ({ run }) => defaults(run, { circle: 'Tarot Notebook' }) })
  const { route, all, get, run, now } = app
  common(app, { editable: ['circle'], onRemove: (pid) => { run('DELETE FROM draws WHERE person=?', pid) } })
  const today = () => isoDay(now())
  const view = (d) => ({ ...d, cards: JSON.parse(d.cards), stage: d.later ? 'reflected' : d.note ? 'pondering' : 'drawn' })
  const draws = (pid) => all('SELECT * FROM draws WHERE person=? ORDER BY at DESC, rowid DESC', pid).map(view)
  const patterns = (list) => { const count = (items) => { const m = {}; for (const x of items) m[x] = (m[x] ?? 0) + 1; return Object.entries(m).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value) }; const cards = list.flatMap((d) => d.cards); return { total: list.length, cards: count(cards.map((c) => c.name)).filter((x) => x.value > 1).slice(0, 8), suits: count(cards.map((c) => c.suit)), reversed: cards.length ? Math.round((cards.filter((c) => c.reversed).length / cards.length) * 100) : 0 } }
  const draw = (b, pid) => { must(Object.hasOwn(SPREADS, b.spread), 'Choose a spread'); const cards = deal(SPREADS[b.spread].length).map((c, i) => ({ ...c, position: SPREADS[b.spread][i] })); const did = id(); run('INSERT INTO draws(id,person,date,at,spread,question,cards) VALUES(?,?,?,?,?,?,?)', did, pid, today(), now().getTime(), b.spread, text(b.question, 200), JSON.stringify(cards)); return { id: did, cards } }
  const mine = (did, pid) => { const d = get('SELECT * FROM draws WHERE id=? AND person=?', String(did), pid); must(d, 'Draw not found', 404); return d }

  route('GET', '/api/book', 'staff', ({ user }) => { const list = draws(user.id); return { today: today(), spreads: SPREADS, draws: list.slice(0, 60), patterns: patterns(list) } })
  route('POST', '/api/draws', 'staff', ({ body, user }) => draw(body, user.id))
  // The first writing is the note; what you add on a later day is the look back.
  route('POST', '/api/draws/:id', 'staff', ({ params, body, user }) => { const d = mine(params.id, user.id); run('UPDATE draws SET note=?, later=? WHERE id=?', body.note === undefined ? d.note : text(body.note, 2000), body.later === undefined ? d.later : text(body.later, 2000), d.id); if (body.later) must(d.date < today(), 'Come back another day to look back') })
  route('DELETE', '/api/draws/:id', 'staff', ({ params, user }) => { run('DELETE FROM draws WHERE id=?', mine(params.id, user.id).id) })
  route('GET', '/api/export', 'staff', ({ user }) => ({ rows: [['date', 'spread', 'question', 'cards', 'note', 'looking back'], ...draws(user.id).map((d) => [d.date, d.spread, d.question, d.cards.map((c) => `${c.position}: ${c.name}${c.reversed ? ' (reversed)' : ''}`).join('; '), d.note, d.later])] }))

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  tools.push({ name: 'card_patterns', description: 'Which cards and suits keep appearing in the owner’s notebook. Does not return their writing.', inputSchema: object({}), run: () => patterns(draws(get("SELECT id FROM users WHERE role='owner'").id)) })
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Tarot Notebook is running: http://localhost:${await build().listen()}`)
