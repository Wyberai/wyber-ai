import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const tank = () => h('div', { class: 'tank', 'aria-hidden': 'true' }, h('u'), Array.from({ length: 9 }, (_, i) => h('i', { style: `--i:${i};--x:${(i * 37) % 86 + 6}%` })))
const adult = () => h('label', { class: 'row' }, input('adult', { type: 'checkbox', required: true }), 'I am 18 or over')

async function site() {
  const s = await api('/public/bar')
  const box = {}
  const total = h('strong', {}, money(0, s.currency))
  const sum = () => { total.textContent = money(s.beers.reduce((n, b) => n + (box[b.id] || 0) * b.price, 0), s.currency) }
  const beer = (b) => h('article', { class: 'beer' }, h('small', {}, `${b.style}${b.abv !== null ? ` · ${b.abv}%` : ''}`), h('h3', {}, b.name), h('p', {}, b.blurb), h('div', { class: 'row between' }, h('b', {}, money(b.price, s.currency)), b.stock > 0 ? h('input', { type: 'number', min: 0, max: Math.min(48, b.stock), value: 0, 'aria-label': `How many ${b.name}`, oninput: (e) => { box[b.id] = Math.max(0, Math.floor(Number(e.target.value) || 0)); sum() } }) : h('span', { class: 'muted' }, 'brewing')))
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, s.brewery), h('a', { href: '#beers' }, 'Beer'), h('a', { href: '#taste' }, 'Tastings'), h('a', { href: '#how' }, 'Visit'), h('span', {}, s.address)),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Small tanks, short journeys'), h('p', {}, 'A seven barrel brewery in an old dairy, open for tastings from Friday to Sunday.'), h('a', { class: 'cta', href: '#taste' }, 'Book a tasting')), tank()),
      h('section', { id: 'beers' }, h('h2', {}, 'Take some home'), h('div', { class: 'grid' }, s.beers.map(beer)), h('div', { class: 'card' }, h('p', {}, 'Your box: ', total, ' · collect and pay at the brewery'), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), adult()], 'Put my box by', async (v) => { const lines = Object.entries(box).filter(([, n]) => n > 0).map(([id, count]) => ({ beer: id, count })); const r = await api('/public/orders', 'POST', { name: v.name, email: v.email, adult: !!v.adult, lines }); location.href = `/?order=${r.token}` }))),
      h('section', { id: 'how' }, h('h2', {}, 'A visit'), h('ol', { class: 'steps' }, ['Pick a tasting', 'Tour the tanks', 'Take some home'].map((x) => h('li', {}, x)))),
      h('section', { id: 'taste', class: 'card' }, h('h2', {}, 'Book a tasting'), h('p', {}, `${money(s.tasting, s.currency)} a head, paid on the day.`), form([field('Session', select('session', s.sessions.map((x) => [`${x.date}|${x.time}`, `${day(x.date)} ${x.time} · ${x.left} seats`]))), field('People', input('people', { type: 'number', min: 1, max: 8, value: 2 })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), adult()], 'Book a tasting', async (v) => { const [date, time] = v.session.split('|'); const r = await api('/public/tastings', 'POST', { ...v, date, time, adult: !!v.adult }); location.href = `/?tasting=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Brewer sign-in')))))
}

async function visitPage(kind, token, given) {
  const v = given ?? await api(`/public/${kind}/${token}`)
  const can = v.state === 'booked' || v.state === 'waiting'
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, v.brewery), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, kind === 'tasting' ? `Tasting, ${day(v.date)} at ${v.time}` : 'Your box'), badge(v.state, v.state === 'cancelled' ? 'bad' : 'good')), kind === 'tasting' ? h('p', {}, `${v.people} people · ${money(v.total, v.currency)} on the day`) : [v.lines.map((l) => h('p', {}, `${l.count} × ${l.name}`)), h('p', {}, `${money(v.total, v.currency)} at the bar`)], h('p', { class: 'muted' }, `${v.address}. Please bring ID.`), can && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this?')) await visitPage(kind, token, await api(`/public/${kind}/${token}`, 'POST', {})) }) }, 'Cancel'))))
}

const admin = () => shell({ root, appName: 'Hollowbrook Brewery', screens: {
  tanks: { label: 'Tanks', async render(state) {
    const d = await api('/cellar')
    const act = (w, body) => api(`/brews/${w.id}`, 'POST', body).then(state.show)
    const free = Array.from({ length: d.tanks }, (_, i) => i + 1).filter((n) => !d.brews.some((w) => w.tank === n))
    return [head('Tanks'), d.brews.map((w) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `Tank ${w.tank} · ${w.name} · ${w.litres} L`), badge(w.state, w.state === 'conditioning' ? 'good' : 'warn')), h('p', {}, `Started ${day(w.started)} · gravity ${w.og} to ${w.gravity}${w.abv !== null ? ` · ${w.abv}%` : ''}`), form([field(`Gravity, tank ${w.tank}`, input('gravity', { type: 'number', value: w.gravity }))], 'Log reading', (v) => act(w, { what: 'reading', gravity: v.gravity })), w.state === 'fermenting' ? h('button', { onclick: guard(() => act(w, { what: 'condition' })) }, 'Start conditioning') : form([field('Cans filled', input('cans', { type: 'number', required: true }))], 'Package', (v) => act(w, { what: 'package', cans: v.cans })))), !d.brews.length && h('p', { class: 'muted' }, 'All tanks are empty.'), free.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'New brew'), form([field('Beer', select('beer', d.beers.map((b) => [b.id, b.name]))), h('div', { class: 'row' }, field('Tank', select('tank', free.map((n) => [n, n]))), field('Litres', input('litres', { type: 'number', value: 800, max: d.max })), field('Starting gravity', input('og', { type: 'number', value: 1048 })))], 'Brew it', async (v) => { await api('/brews', 'POST', v); await state.show() }))]
  } },
  bar: { label: 'Bar', async render(state) {
    const d = await api('/cellar')
    const post = (o, what) => guard(async () => { await api(`/orders/${o.id}`, 'POST', { what }); await state.show() })
    return [head('Bar'), h('div', { class: 'card' }, h('h2', {}, 'Boxes to collect'), d.orders.map((o) => h('div', { class: 'row between' }, `${o.name}: ${o.lines.map((l) => `${l.count} ${l.name}`).join(', ')} · ${money(o.total, d.currency)}`, h('span', { class: 'row' }, h('button', { onclick: post(o, 'collected') }, 'Collected'), h('button', { class: 'ghost', onclick: post(o, 'cancel') }, 'Cancel')))), !d.orders.length && h('p', { class: 'muted' }, 'None waiting.')), h('div', { class: 'card' }, h('h2', {}, 'Tastings'), d.tastings.map((t) => h('p', {}, `${day(t.date)} ${t.time} · ${t.name} · ${t.people}`)), !d.tastings.length && h('p', { class: 'muted' }, 'None booked.'))]
  } },
  stock: { label: 'Stock', owner: true, async render(state) { const d = await api('/cellar'); return [head('Stock and prices'), d.beers.map((b) => h('details', { class: 'card' }, h('summary', {}, `${b.name} · ${b.stock} cans · ${money(b.price, d.currency)}`), form([field('Price', input('price', { type: 'number', step: '0.01', value: b.price / 100 })), field('Cans in stock', input('stock', { type: 'number', value: b.stock }))], 'Save', async (v) => { await api(`/beers/${b.id}`, 'POST', { price: toCents(v.price), stock: v.stock }); await state.show() })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('order')) guard(() => visitPage('order', q.get('order')))()
else if (q.has('tasting')) guard(() => visitPage('tasting', q.get('tasting')))()
else guard(site)()
