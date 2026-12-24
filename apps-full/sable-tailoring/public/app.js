import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const STAGE = { consult: 'first talk', measured: 'measured', cutting: 'being cut', basted: 'basted fitting', finishing: 'finishing', ready: 'ready', collected: 'collected' }
const thread = () => { const d = h('div', { class: 'thread', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 220 260"><path class="cut" d="M75 30L30 60 15 130l30 8 12-45v145h106V93l12 45 30-8-15-70-45-30-35 45z"/><path class="stitch" d="M75 30l35 45 35-45M110 75v155M70 160h28M122 160h28"/></svg>'; return d }
const slotField = (slots) => field('Time', select('slot', slots.map((s) => [`${s.date}|${s.time}`, `${day(s.date)} at ${s.time}`])))

async function site() {
  const s = await api('/public/shop')
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.shop), h('a', { href: '#make' }, 'We make'), h('a', { href: '#how' }, 'Fittings'), h('a', { href: '#book' }, 'Book')),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Made to your shoulders, not a chart'), h('p', {}, 'A tailor with a cutting table in the window who fits twice before finishing anything.'), h('a', { class: 'cta', href: '#book' }, 'Book a fitting'), h('p', { class: 'muted' }, `Allow about ${s.weeks} weeks.`)), thread()),
      h('section', { id: 'make' }, h('h2', {}, 'We make'), h('div', { class: 'marquee' }, h('div', {}, s.garments.concat(s.garments).map((g, i) => h('span', { 'aria-hidden': String(i >= s.garments.length) }, g))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Measure and talk', 'Basted fitting', 'Final press'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a first talk'), form([field('Garment', select('garment', s.garments.map((g) => [g, g]))), field('What is it for?', input('occasion', { required: true })), field('Needed by (optional)', input('wanted', { type: 'date' })), slotField(s.slots), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book', async (v) => { const [date, time] = v.slot.split('|'); const r = await api('/public/orders', 'POST', { ...v, date, time }); location.href = `/?order=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Workroom sign-in')))))
}

async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const post = async (body) => orderPage(token, await api('/public/order/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, o.shop), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, o.garment), badge(STAGE[o.stage], ['ready', 'collected'].includes(o.stage) ? 'good' : 'warn')), h('p', {}, o.name), o.cloth && h('p', {}, o.cloth), o.price && h('p', {}, `${money(o.price, o.currency)} · paid ${money(o.paid, o.currency)}`), o.fitting && h('p', {}, `Booked ${day(o.fitting)} at ${o.time}`), o.fitting && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this time?')) await post({ what: 'unbook' }) }) }, 'Change the time')),
    o.canBook && h('div', { class: 'card' }, form([slotField(o.slots)], 'Book this time', (v) => { const [date, time] = v.slot.split('|'); return post({ what: 'book', date, time }) })),
    o.history.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'So far'), o.history.map((x) => h('p', {}, `${day(x.date)} · ${STAGE[x.stage]}${x.note ? ` · ${x.note}` : ''}`)))))
}

function card(o, state, d) {
  const post = async (body) => { await api(`/orders/${o.id}`, 'POST', body); await state.show() }
  const next = d.stages[d.stages.indexOf(o.stage) + 1]
  return h('details', { class: 'card', open: state.open === o.id, ontoggle: (e) => { if (e.target.open) state.open = o.id } }, h('summary', {}, `${o.name} · ${o.garment} `, badge(STAGE[o.stage], o.tight ? 'bad' : 'warn'), o.tight ? badge(`needed ${day(o.wanted)}`, 'bad') : null), h('p', { class: 'muted' }, `${o.occasion} · ${o.phone} · ${o.email}${o.fitting ? ` · ${day(o.fitting)} ${o.time}` : ''}`), o.price && h('p', {}, `${o.cloth} · ${money(o.price, d.currency)} · paid ${money(o.paid, d.currency)}`),
    form([h('div', { class: 'measures' }, d.measures.map((k) => field(`${k} cm`, input(k, { type: 'number', step: '0.5', value: o.measures[k] ?? '' })))), o.measured && h('p', { class: 'muted' }, `Taken ${o.measured}`)], 'Save measurements', (v) => post({ what: 'measure', measures: v })),
    ['consult', 'measured'].includes(o.stage) && form([h('div', { class: 'row' }, field('Cloth', input('cloth', { value: o.cloth, required: true })), field('Price', input('price', { type: 'number', step: '0.01', value: o.price ? o.price / 100 : '', required: true })))], 'Save quote', (v) => post({ what: 'quote', cloth: v.cloth, price: toCents(v.price) })),
    o.price && o.paid < o.price && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })),
    next && next !== 'measured' && form([field(next === 'finishing' ? 'What changed at the basted fitting' : 'Note', input('note', { required: next === 'finishing' }))], `Move to ${STAGE[next]}`, (v) => post({ what: 'next', ...v })),
    form([field('Workroom notes', input('notes', { value: o.notes }))], 'Save note', (v) => post({ what: 'note', ...v })))
}

const admin = () => shell({ root, appName: 'Sable Tailoring', screens: {
  orders: { label: 'Orders', async render(state) { const d = await api('/bench'); return [head('Orders'), d.orders.map((o) => card(o, state, d)), !d.orders.length && h('p', { class: 'muted' }, 'No orders.')] } },
  diary: { label: 'Diary', async render() { const d = await api('/bench'); const list = d.orders.filter((o) => o.fitting && o.fitting >= d.today).sort((a, b) => (a.fitting + a.time).localeCompare(b.fitting + b.time)); return [head('Fittings'), list.map((o) => h('div', { class: 'card row between' }, `${day(o.fitting)} ${o.time} · ${o.name} · ${o.garment}`, badge(STAGE[o.stage]))), !list.length && h('p', { class: 'muted' }, 'No fittings booked.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('order')) guard(() => orderPage(q.get('order')))()
else guard(site)()
