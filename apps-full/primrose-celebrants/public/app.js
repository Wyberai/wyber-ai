import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const area = (name, label, value = '', rows = 4) => { const t = h('textarea', { name, rows, 'aria-label': label }); t.value = value; return t }
const petals = () => h('div', { class: 'petals', 'aria-hidden': 'true' }, Array.from({ length: 12 }, (_, i) => h('i', { style: `--i:${i};--x:${(i * 29) % 94}%` })))

async function site() {
  const s = await api('/public/celebrant')
  const kinds = ['Wedding ceremony', 'Vow renewal', 'Naming day', 'Memorial', 'Elopement words', 'Bilingual ceremony', 'Script only', 'Rehearsal']
  const note = h('p', { role: 'status', class: 'muted' })
  const date = input('date', { type: 'date', min: s.today, required: true, onchange: () => { note.textContent = s.taken.includes(date.value) ? 'That day is taken.' : '' } })
  swap(root, h('div', { class: 'site' },
    h('header', { class: 'top' }, h('strong', {}, s.business), h('nav', {}, h('a', { href: '#ceremonies' }, 'Ceremonies'), h('a', { href: '#chat' }, 'Chat'))),
    h('section', { class: 'centre' }, petals(), h('h1', {}, 'A ceremony that sounds like the two of you'), h('p', {}, 'A celebrant who writes every ceremony from scratch after listening for longer than you expect.'), h('a', { class: 'cta', href: '#chat' }, 'Arrange a chat')),
    h('section', { id: 'ceremonies' }, h('div', { class: 'marquee' }, h('div', {}, kinds.concat(kinds).map((k, i) => h('span', { 'aria-hidden': String(i >= kinds.length) }, k))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Coffee and stories', 'A draft to edit', 'The day itself'].map((x) => h('li', {}, x)))),
    h('section', { id: 'chat', class: 'card' }, h('h2', {}, 'Arrange a chat'), form([field('Ceremony', select('kind', s.kinds.map((k) => [k, k]))), field('Date', date), note, field('Where', input('place', { required: true })), field('Your names', input('names', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Say hello', async (v) => { const r = await api('/public/ceremonies', 'POST', v); location.href = `/?ours=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Celebrant sign-in'))))
}

async function ourPage(token, given) {
  const c = given ?? await api('/public/ceremony/' + token)
  const post = async (body) => ourPage(token, await api('/public/ceremony/' + token, 'POST', body))
  const d = c.drafts[0]
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.business), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, c.names), badge({ asked: 'getting to know you', held: 'your date is held', done: 'what a day', released: 'released' }[c.state], c.state === 'held' || c.state === 'done' ? 'good' : 'warn')), h('p', {}, `${c.kind} · ${day(c.date)} · ${c.place}`), c.fee && h('p', {}, `Fee ${money(c.fee, c.currency)} · paid ${money(c.paid, c.currency)}${c.paid < c.fee ? ` · balance by ${day(c.balanceBy)}` : ''}`), c.fee && c.state === 'asked' && h('p', { class: 'muted' }, `The date is yours once ${money(c.deposit, c.currency)} is in.`)),
    d && h('div', { class: 'card stack' }, h('h2', {}, `Draft ${d.n}`), h('div', { class: 'script' }, d.body), d.comment && h('p', { class: 'muted' }, `Your notes: ${d.comment}`), c.approved ? badge(`you approved draft ${c.approved}`, 'good') : [form([field('What sounds wrong or is missing?', area('comment', 'What sounds wrong or is missing?'))], 'Send notes', (v) => post({ what: 'comment', n: d.n, ...v })), h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Approve these words?')) await post({ what: 'approve', n: d.n }) }) }, 'These are our words')]),
    ['asked', 'held'].includes(c.state) && !c.approved && h('div', { class: 'card' }, h('h2', {}, 'Your stories'), form([field('How did it begin?', area('met', 'How did it begin?', c.met)), field('Things you want said', area('said', 'Things you want said', c.said)), field('Songs, readings and people you love', area('loved', 'Songs, readings and people you love', c.loved)), field('Please do not mention', area('avoid', 'Please do not mention', c.avoid, 2))], 'Save', (v) => post({ what: 'stories', ...v }))), h('p', { class: 'muted' }, 'This address is private to you. Keep it safe.')))
}

function card(c, state, d) {
  const post = async (body) => { await api(`/ceremonies/${c.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.date} · ${c.names} · ${c.kind} `, badge(c.state, c.state === 'held' ? 'good' : 'warn'), c.balanceLate ? badge('balance late', 'bad') : null), h('p', { class: 'muted' }, `${c.place} · ${c.email} · ${c.phone}`), c.fee && h('p', {}, `Fee ${money(c.fee, d.currency)} · owing ${money(c.owing, d.currency)}`), [['Began', c.met], ['Say', c.said], ['Love', c.loved], ['Never mention', c.avoid]].map(([k, v]) => v && h('p', {}, `${k}: ${v}`)),
    c.state === 'asked' && form([h('div', { class: 'row' }, field('Fee', input('fee', { type: 'number', required: true })), field('Deposit', input('deposit', { type: 'number', required: true })))], 'Send fee', (v) => post({ what: 'quote', fee: toCents(v.fee), deposit: toCents(v.deposit) })),
    c.fee && c.owing > 0 && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })),
    c.drafts[0]?.comment && h('p', {}, `Their notes on draft ${c.drafts[0].n}: ${c.drafts[0].comment}`), c.approved ? badge(`draft ${c.approved} approved`, 'good') : c.state === 'held' ? form([field('Script', area('body', 'Script', c.drafts[0]?.body ?? '', 10))], `Send draft ${(c.drafts[0]?.n ?? 0) + 1}`, (v) => post({ what: 'draft', ...v })) : null,
    h('div', { class: 'row' }, c.state === 'held' && c.date <= d.today && h('button', { onclick: guard(() => post({ what: 'done' })) }, 'Ceremony done'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Release this date and tell them?')) await post({ what: 'release' }) }) }, 'Release')))
}

const admin = () => shell({ root, appName: 'Primrose Celebrants', screens: {
  diary: { label: 'Diary', async render(state) { const d = await api('/diary'); return [head('Diary'), d.ceremonies.map((c) => card(c, state, d)), !d.ceremonies.length && h('p', { class: 'muted' }, 'No ceremonies yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('ours')) guard(() => ourPage(q.get('ours')))()
else guard(site)()
