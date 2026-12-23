import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const plus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const MONTHS = 'JFMAMJJASOND'
const bloom = (i) => h('div', { class: 'bloom', style: `--i:${i}`, 'aria-hidden': 'true' }, Array.from({ length: 7 }, (_, k) => h('i', { style: `--k:${k}` })), h('b'))

async function site() {
  const s = await api('/public/studio')
  const now = Number(s.today.slice(5, 7))
  const piece = select('piece', s.pieces.map((p) => [p.id, p.name]), s.pieces[5].id)
  const date = input('date', { type: 'date', min: plus(s.today, 1), value: plus(s.today, 3), required: true })
  const collect = input('collect', { type: 'checkbox' }), weekly = input('weekly', { type: 'checkbox' })
  const where = h('div', { class: 'stack' }, field('Who it is for', input('to_name')), field('Address', input('address')), field('Postcode', input('postcode')))
  const weeklyRow = h('label', { class: 'row' }, weekly, 'Every week until I stop')
  const sync = () => { where.hidden = collect.checked; weeklyRow.hidden = s.pieces.find((p) => p.id === piece.value).kind !== 'Weekly' }
  collect.addEventListener('change', sync); piece.addEventListener('change', sync); sync()
  const card = (p) => { const inSeason = p.months.split(',').includes(String(now)); return h('button', { class: inSeason ? 'bouquet' : 'bouquet out', onclick: () => { piece.value = p.id; sync(); document.getElementById('order').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, p.name), h('span', {}, p.stems), h('b', {}, money(p.price, s.currency)), h('small', { class: 'months', 'aria-label': 'Months available' }, [...MONTHS].map((m, i) => h('i', { class: p.months.split(',').includes(String(i + 1)) ? 'on' : '' }, m)))) }
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.studio), h('a', { href: '#flowers' }, 'Flowers'), h('a', { href: '#how' }, 'How'), h('a', { href: '#order' }, 'Order')),
    h('section', { class: 'mosaic' }, h('div', { class: 'tile words' }, h('h1', {}, 'Seasonal stems, never wrapped in plastic'), h('p', {}, 'A studio florist growing a third of its own stems and buying the rest from growers within an hour.'), h('a', { class: 'cta', href: '#order' }, 'Order flowers')), [0, 1, 2, 3].map((i) => h('div', { class: 'tile' }, bloom(i)))),
    h('section', { id: 'flowers' }, h('h2', {}, 'What we make'), h('div', { class: 'marquee' }, h('div', {}, s.pieces.map(card), s.pieces.map((p) => { const c = card(p); c.tabIndex = -1; c.setAttribute('aria-hidden', 'true'); return c })))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Share the occasion', 'We suggest what is in season', 'Delivered and set up'].map((x) => h('li', {}, x)))),
    h('section', { id: 'order', class: 'card' }, h('h2', {}, 'Order flowers'), form([field('Arrangement', piece), field('Day', date), field('Occasion', input('occasion')), h('label', { class: 'row' }, collect, `I will collect (saves ${money(s.delivery, s.currency)} delivery)`), where, field('Card message', input('message', { maxlength: 200 })), weeklyRow, field('Your name', input('name', { required: true })), field('Your email', input('email', { type: 'email', required: true }))], 'Order flowers', async (v) => { const r = await api('/public/orders', 'POST', { ...v, collect: !!v.collect, weekly: !!v.weekly && !weeklyRow.hidden }); location.href = `/?order=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Studio sign-in'))))
}

async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const post = (body) => guard(async () => orderPage(token, await api('/public/order/' + token, 'POST', body)))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, o.studio), h('div', { class: 'card stack' }, h('h2', {}, o.piece), h('p', {}, o.stems), h('p', {}, o.address ? `To ${o.to}, ${o.address}` : 'For collection'), o.message && h('p', {}, `Card: “${o.message}”`), h('p', {}, `${money(o.price, o.currency)}${o.weekly ? ' each week' : ''}`), o.weekly && o.state === 'on' && h('button', { class: 'ghost', onclick: () => { if (confirm('Stop the weekly flowers?')) post({ what: 'stop' })() } }, 'Stop weekly'), o.state === 'stopped' && badge('stopped', 'bad')), h('div', { class: 'card stack' }, o.drops.map((d) => h('div', { class: 'row between' }, day(d.date), h('span', { class: 'row' }, badge(d.state, d.state === 'delivered' ? 'good' : d.state === 'skipped' ? 'bad' : ''), d.can_skip && h('button', { class: 'ghost', onclick: post({ what: 'skip', drop: d.id }) }, 'Skip')))))))
}

const admin = () => shell({ root, appName: 'Rosehip Florals', screens: {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench' + (state.date ? `?date=${state.date}` : ''))
    const post = (path, body) => guard(async () => { await api(path, 'POST', body); await state.show() })
    return [head('Bench'), h('div', { class: 'week' }, d.ahead.map((a) => h('button', { class: a.date === d.date ? 'on' : '', 'aria-pressed': String(a.date === d.date), onclick: () => { state.date = a.date; state.show() } }, h('span', {}, day(a.date)), h('i', { style: `--v:${Math.round((a.load / d.bench) * 100)}%` })))), h('p', { class: 'muted' }, `${day(d.date)}: ${d.load} of ${d.bench} bench points used. Listed in postcode order.`), d.drops.map((x) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${x.piece}${x.every ? ' · weekly' : ''}`), badge(x.state, x.state === 'delivered' ? 'good' : '')), h('p', {}, x.address ? `${x.postcode} · ${x.to_name}, ${x.address}` : `Collection · ${x.name}`), h('p', { class: 'muted' }, [x.stems, x.occasion, x.message && `card: ${x.message}`].filter(Boolean).join(' · ')), h('div', { class: 'row' }, x.state === 'due' && h('button', { class: 'primary', onclick: post(`/drops/${x.id}`, { state: 'made' }) }, 'Made'), x.state === 'made' && h('button', { class: 'primary', onclick: post(`/drops/${x.id}`, { state: 'delivered' }) }, x.address ? 'Delivered' : 'Collected'), h('button', { onclick: post(`/orders/${x.order_}/paid`, {}) }, x.paid ? 'Paid ✓' : `Take ${money(x.price, d.currency)}`)))), !d.drops.length && h('p', { class: 'muted' }, 'Nothing for that day.')]
  } },
  list: { label: 'Arrangements', owner: true, async render(state) {
    const d = await api('/bench')
    return [head('Arrangements'), d.pieces.map((p) => h('details', { class: 'card' }, h('summary', {}, `${p.name} · ${money(p.price, d.currency)}`), form([field('Price', input('price', { type: 'number', value: p.price / 100 })), field('Months, as numbers', input('months', { value: p.months })), field('Stems', input('stems', { value: p.stems }))], 'Save', async (v) => { await api(`/pieces/${p.id}`, 'POST', { ...v, price: toCents(v.price) }); await state.show() })))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('order')) guard(() => orderPage(q.get('order')))()
else guard(site)()
