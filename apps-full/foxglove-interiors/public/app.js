import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const area = (name, label, value = '') => { const t = h('textarea', { name, rows: 3, 'aria-label': label, required: true }); t.value = value; return t }
const board = () => h('div', { class: 'board', 'aria-hidden': 'true' }, ['#c96f4a', '#e9c46a', '#2a9d8f', '#264653', '#e7d9c4', '#8ab17d'].map((c, i) => h('i', { style: `--i:${i};background:${c}` })))
const swatches = (s) => s && h('div', { class: 'row' }, s.split(' ').map((c) => { const x = h('span', { class: 'swatch', title: c, role: 'img', 'aria-label': `Colour ${c}` }); x.style.background = c; return x }))
const STATE = { visit: 'visit booked', board: 'drawing up', approving: 'your say', ordering: 'ordering', install: 'ready to install' }

async function site() {
  const s = await api('/public/studio')
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'flip-hero' }, board(), h('div', {}, h('h1', {}, 'Rooms that look like you live there'), h('p', {}, 'An interior designer who starts with the things you already love and shows the budget line by line.'), h('a', { class: 'cta', href: '#book' }, 'Book a consultation'))),
      h('section', { id: 'rooms' }, h('h2', {}, 'What we do'), h('ul', { class: 'rows' }, ['Room consultation', 'Colour plan', 'Living room', 'Bedroom', 'Home office', 'Curtain making', 'Styling day', 'Full renovation'].map((r) => h('li', {}, h('a', { href: '#book' }, r))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Visit and listen', 'Mood board and budget', 'We order and install'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a consultation'), form([field('Room', select('room', s.rooms.map((r) => [r, r]))), field('Day', select('visit', s.visits.map((d) => [d, day(d)]))), field('What do you love that must stay?', area('love', 'What do you love that must stay?')), field('Budget', input('budget', { type: 'number', min: 0, step: 100, value: 3000 })), field('Address', input('address', { required: true })), field('Your name', input('client', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book the visit', async (v) => { const r = await api('/public/rooms', 'POST', { ...v, budget: toCents(v.budget) }); location.href = `/?room=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Studio sign-in'))),
    h('aside', {}, h('strong', {}, s.studio), h('a', { href: '#rooms' }, 'Rooms'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))))
}

async function roomPage(token, given) {
  const r = given ?? await api('/public/room/' + token)
  const post = (what, item) => guard(async () => roomPage(token, await api('/public/room/' + token, 'POST', { what, item })))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, r.studio), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, r.room), badge(STATE[r.state] ?? r.state, r.state === 'install' ? 'good' : 'warn')), h('p', {}, r.state === 'visit' ? `We visit ${day(r.visit)}.` : r.address), r.mood && h('p', {}, r.mood), swatches(r.colours)),
    r.items.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Line by line'), r.items.map((i) => h('div', { class: 'line' }, h('div', { class: 'row between' }, h('span', {}, `${i.name} · ${i.supplier}`), h('strong', {}, i.keep ? 'kept' : money(i.price, r.currency))), !i.keep && (i.state !== 'proposed' ? badge(i.state === 'ordered' ? `due ${day(i.due)}` : 'arrived', i.state === 'arrived' ? 'good' : 'warn') : r.state === 'approving' || r.state === 'ordering' ? h('div', { class: 'row' }, h('button', { class: i.answer === 'yes' ? 'primary' : '', 'aria-pressed': String(i.answer === 'yes'), onclick: r.state === 'approving' ? post('yes', i.id) : null, disabled: r.state !== 'approving' }, 'Yes'), h('button', { class: i.answer === 'no' ? 'primary' : '', 'aria-pressed': String(i.answer === 'no'), onclick: r.state === 'approving' ? post('no', i.id) : null, disabled: r.state !== 'approving' }, 'No')) : null))),
      h('p', {}, `Approved ${money(r.spend.approved, r.currency)} of ${money(r.budget, r.currency)} budget.`), r.spend.proposed > r.budget && h('p', { class: 'error' }, `Everything listed would be ${money(r.spend.proposed, r.currency)}, over budget.`)), h('p', { class: 'muted' }, 'This address is your room page.')))
}

function card(r, state, d) {
  const post = async (body) => { await api(`/rooms/${r.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === r.id, ontoggle: (e) => { if (e.target.open) state.open = r.id } }, h('summary', {}, `${r.room} · ${r.address} · ${r.client} `, badge(STATE[r.state] ?? r.state, 'warn'), r.late ? badge(`${r.late} late`, 'bad') : null), h('p', {}, `Loves: ${r.love}`), h('p', { class: 'muted' }, `Budget ${money(r.budget, d.currency)} · approved ${money(r.spend.approved, d.currency)} · visit ${r.visit} · ${r.email}`),
    form([field('The idea', area('mood', 'The idea', r.mood)), field('Colour codes', input('colours', { value: r.colours, placeholder: '#a0522d #e9c46a' }))], 'Save board', (v) => post({ what: 'mood', ...v })), swatches(r.colours),
    form([h('div', { class: 'row' }, field('Item', input('name', { required: true })), field('Supplier', input('supplier')), field('Price', input('price', { type: 'number', step: '0.01', value: 0 }))), h('label', { class: 'row' }, input('keep', { type: 'checkbox' }), 'They own it already')], 'Add line', (v) => post({ what: 'item', ...v, keep: !!v.keep, price: toCents(v.price) })),
    r.items.map((i) => h('div', { class: 'row between' }, `${i.name} · ${i.keep ? 'theirs' : money(i.price, d.currency)} · ${i.state === 'proposed' ? i.answer : i.state}`, i.state === 'proposed' && i.answer === 'yes' && !i.keep ? (() => { const due = h('input', { type: 'date', min: d.today, value: d.today, 'aria-label': `Due date for ${i.name}` }); return h('span', { class: 'row' }, due, h('button', { onclick: guard(() => post({ what: 'order', item: i.id, due: due.value })) }, 'Ordered')) })() : i.state === 'ordered' ? h('button', { onclick: guard(() => post({ what: 'arrived', item: i.id })) }, 'Arrived') : i.state === 'proposed' ? h('button', { class: 'ghost', 'aria-label': `Remove ${i.name}`, onclick: guard(() => post({ what: 'remove', item: i.id })) }, '×') : null)),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post({ what: 'send' })) }, 'Send to client'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this room?')) await post({ what: 'close' }) }) }, 'Close')))
}

const admin = () => shell({ root, appName: 'Foxglove Interiors', screens: {
  rooms: { label: 'Rooms', async render(state) { const d = await api('/office'); return [head('Rooms'), d.rooms.map((r) => card(r, state, d)), !d.rooms.length && h('p', { class: 'muted' }, 'No rooms yet.')] } },
  orders: { label: 'Orders', async render() { const d = await api('/office'); const list = d.rooms.flatMap((r) => r.items.filter((i) => i.state === 'ordered').map((i) => ({ ...i, address: r.address }))).sort((a, b) => a.due.localeCompare(b.due)); return [head('On order'), list.map((i) => h('div', { class: 'card row between' }, `${i.name} · ${i.supplier} · ${i.address}`, badge(`due ${day(i.due)}`, i.due < d.today ? 'bad' : ''))), !list.length && h('p', { class: 'muted' }, 'Nothing on order.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('room')) guard(() => roomPage(q.get('room')))()
else guard(site)()
