import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const scoop = (f, i) => h('i', { class: 'scoop', style: `--c:${f.colour};--i:${i}`, title: f.name })

async function site() {
  const s = await api('/public/shop')
  const found = h('div', { 'aria-live': 'polite' })
  const take = async (p, date) => {
    const o = await api('/public/offer?' + new URLSearchParams({ date }))
    const flavours = p.name === 'Sorbet trio' ? o.flavours.filter((f) => f.allergens === 'none') : o.flavours
    const picks = Array.from({ length: p.picks }, (_, i) => field(`Flavour ${i + 1}`, select(`pick${i}`, flavours.map((f) => [f.id, `${f.name} (${f.allergens})`]))))
    const when = input('date', { type: 'date', min: s.today, value: o.date, required: true })
    when.addEventListener('change', guard(() => take(p, when.value)))
    swap(found, h('div', { class: 'card stack' }, h('h3', {}, `${p.name}, ${money(p.price, s.currency)}`), o.slots.length && o.litresLeft ? form([field('Collect on', when), field('At', select('slot', o.slots.map((x) => [x, x]))), picks, field('How many', input('qty', { type: 'number', min: 1, max: 10, value: 1 })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), field('Message for the cake or cart', input('note'))], 'Order it', async (v) => { const r = await api('/public/orders', 'POST', { ...v, product: p.name, picks: picks.map((_, i) => v[`pick${i}`]) }); location.href = `/?tub=${r.token}` }) : [field('Collect on', when), h('p', {}, 'Nothing left that day. Try another.')]))
    found.scrollIntoView({ behavior: 'smooth' })
  }
  const soonest = (p) => { const x = new Date(s.today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + Math.max(1, p.notice)); return x.toISOString().slice(0, 10) }
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'giant' }, h('div', { class: 'cone', 'aria-hidden': 'true' }, s.flavours.slice(0, 3).map(scoop)), h('h1', {}, 'Scoops made this morning'), h('p', {}, 'Churned daily from one farm\'s milk, with flavours that leave when the fruit does.'), h('a', { class: 'cta', href: '#order' }, 'Order a tub')),
      h('section', { id: 'flavours' }, h('h2', {}, 'In the freezer'), h('ul', { class: 'rows' }, s.flavours.map((f, i) => h('li', {}, scoop(f, i), h('strong', {}, f.name), h('span', {}, f.allergens === 'none' ? 'no listed allergens' : f.allergens), h('em', {}, f.until ? `until ${day(f.until)}` : 'all year'))))),
      h('section', { id: 'order' }, h('h2', {}, 'Order'), h('ul', { class: 'rows' }, s.products.map((p) => h('li', {}, h('strong', {}, p.name), h('span', {}, `${p.picks} flavour${p.picks > 1 ? 's' : ''}${p.notice ? `, ${p.notice} days notice` : ''}`), h('em', {}, money(p.price, s.currency)), h('button', { 'aria-label': `Order ${p.name}`, onclick: guard(() => take(p, soonest(p))) }, 'Choose')))), found),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick flavours', 'We churn', 'Collect cold'].map((x) => h('li', {}, x)))),
      h('footer', {}, h('a', { href: '/?admin' }, 'Kitchen sign-in'))),
    h('aside', {}, h('strong', {}, s.shop), h('a', { href: '#flavours' }, 'Flavours'), h('a', { href: '#order' }, 'Order'), h('a', { href: '#how' }, 'How'), h('a', { href: `tel:${s.phone}` }, s.phone))))
}

async function tubPage(token, given) {
  const o = given ?? await api('/public/tub/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, o.shop), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${o.qty} × ${o.product}`), badge({ ordered: 'ordered', ready: 'ready for you', collected: 'collected', cancelled: 'cancelled' }[o.state], o.state === 'cancelled' ? 'bad' : 'good')), h('p', { class: 'figure' }, `${day(o.date)} at ${o.slot}`), o.picks.map((p) => h('p', {}, `${p.name} · ${p.allergens === 'none' ? 'no listed allergens' : `contains ${p.allergens}`}`)), h('p', {}, `${money(o.total, o.currency)} when you collect`), o.canCancel && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this order?')) await tubPage(token, await api(`/public/tub/${token}/cancel`, 'POST', {})) }) }, 'Cancel')), h('p', { class: 'muted' }, `Ring ${o.phone}`)))
}

const admin = () => shell({ root, appName: 'Sandpiper Ice House', screens: {
  day: { label: 'Churn and collect', async render(state) {
    const d = await api('/churn' + (state.date ? `?date=${state.date}` : ''))
    const when = input('date', { type: 'date', value: d.date, 'aria-label': 'Day' })
    when.addEventListener('change', guard(async () => { state.date = when.value; await state.show() }))
    const post = async (o, what) => { await api(`/orders/${o.id}`, 'POST', { what }); await state.show() }
    return [head('Churn and collect'), when, h('div', { class: 'card' }, h('h2', {}, `To churn: ${d.litres} of ${d.limit} litres`), Object.entries(d.sheet).map(([n, l]) => h('p', {}, `${n} · ${l} L`)), !d.orders.length && h('p', { class: 'muted' }, 'No orders this day.')),
      d.orders.map((o) => h('div', { class: 'card row between' }, `${o.slot} · ${o.name} · ${o.qty} × ${o.product} (${o.picks.join(', ')}) · ${money(o.total, d.currency)}${o.note ? ` · ${o.note}` : ''}`, o.state === 'ordered' ? h('button', { onclick: guard(() => post(o, 'ready')) }, `Ready: ${o.name}`) : o.state === 'ready' ? h('button', { class: 'primary', onclick: guard(() => post(o, 'collected')) }, `Collected: ${o.name}`) : badge('collected', 'good'))),
      d.later.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Coming up'), d.later.map((x) => h('button', { class: 'ghost', onclick: guard(async () => { state.date = x.date; await state.show() }) }, `${day(x.date)}: ${x.n}`)))]
  } },
  flavours: { label: 'Flavours', async render(state) { const d = await api('/churn'); const post = async (path, body) => { await api(path, 'POST', body); await state.show() }; return [head('Flavours'), d.flavours.map((f) => h('div', { class: 'card row between' }, `${f.name} · ${f.allergens}${f.until ? ` · until ${day(f.until)}` : ''}`, h('button', { onclick: guard(() => post(`/flavours/${f.id}`, { live: !f.live })) }, f.live ? `Rest ${f.name}` : `Bring back ${f.name}`))), h('div', { class: 'card' }, form([field('Flavour', input('name', { required: true })), field('Allergens, or none', input('allergens', { required: true })), h('div', { class: 'row' }, field('Colour', input('colour', { type: 'color', value: '#e8a0b0' })), field('Ends on', input('until', { type: 'date' })))], 'Add flavour', (v) => post('/flavours', v)))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('tub')) guard(() => tubPage(q.get('tub')))()
else guard(site)()
