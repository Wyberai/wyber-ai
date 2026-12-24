import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, bars, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const cakeArt = () => h('div', { class: 'cake', 'aria-hidden': 'true' }, h('b'), h('i'), h('i'), h('i'), Array.from({ length: 10 }, (_, i) => h('u', { style: `--i:${i};--x:${(i * 41) % 90 + 5}%` })))

async function site() {
  const m = await api('/public/menu')
  const cake = select('cake', m.cakes.map((c) => [c.id, c.name])), note = h('p', { class: 'muted' }), date = input('date', { type: 'date', required: true })
  const pick = () => { const c = m.cakes.find((x) => x.id === cake.value); const min = new Date(m.today + 'T12:00:00Z'); min.setUTCDate(min.getUTCDate() + c.notice); date.min = min.toISOString().slice(0, 10); note.textContent = `Contains ${c.allergens}. ${c.notice} days notice. From ${money(c.price, m.currency)}.` }
  cake.addEventListener('change', pick); pick()
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, m.bakery), h('nav', {}, h('a', { href: '#cakes' }, 'Menu'), h('a', { href: '#how' }, 'How'), h('a', { href: '#order' }, 'Order'))),
    h('section', { class: 'flip-hero' }, cakeArt(), h('div', {}, h('h1', {}, 'Cakes that taste as good as they look'), h('p', {}, 'A home bakery with a registered kitchen, taking eight orders a week so each gets proper time.'), h('a', { class: 'cta', href: '#order' }, 'Order a cake'))),
    h('section', { id: 'cakes' }, h('h2', {}, 'Menu'), h('div', { class: 'marquee' }, h('div', {}, m.cakes.concat(m.cakes).map((c, i) => h('button', { tabindex: i >= m.cakes.length ? '-1' : '0', 'aria-hidden': String(i >= m.cakes.length), onclick: () => { cake.value = c.id; pick(); document.getElementById('order').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, c.name), h('span', {}, `from ${money(c.price, m.currency)}`)))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us the day', 'Choose flavours', 'Collect or delivery'].map((x) => h('li', {}, x)))),
    h('section', { id: 'order', class: 'card' }, h('h2', {}, 'Ask for a cake'), m.full.length > 0 && h('p', { class: 'error' }, `Full weeks starting: ${m.full.map(day).join(', ')}`), form([field('Cake', cake), note, field('The day', date), field('Flavour', select('flavour', m.flavours.map((f) => [f, f]))), field('Message on top', input('message', { maxlength: 80 })), field('Allergies we must know', input('avoid', { maxlength: 200 })), h('label', { class: 'row' }, input('delivery', { type: 'checkbox' }), `Deliver it (${money(m.delivery, m.currency)})`), field('Delivery address', input('address')), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for a price', async (v) => { const r = await api('/public/orders', 'POST', { ...v, delivery: !!v.delivery }); location.href = `/?cake=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Baker sign-in'))))
}

async function cakePage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const post = async (body) => cakePage(token, await api('/public/order/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, o.bakery), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, o.cake), badge(o.state, o.state === 'confirmed' || o.state === 'done' ? 'good' : o.state === 'declined' || o.state === 'cancelled' ? 'bad' : 'warn')), h('p', {}, `${day(o.date)} · ${o.flavour} · ${o.delivery ? 'delivered' : 'collected'}`), o.message && h('p', {}, `“${o.message}”`), h('p', { class: 'muted' }, `Contains ${o.allergens}. Made in a kitchen that also handles nuts.`), o.note && h('p', {}, o.note), o.quote && h('p', { class: 'figure' }, money(o.quote, o.currency)), o.state === 'quoted' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'accept', quote: o.quote })) }, 'Accept this price'), o.state === 'confirmed' && h('p', {}, `Deposit ${money(o.deposit, o.currency)} · paid so far ${money(o.paid, o.currency)}. ${o.bank}`), ['asked', 'quoted'].includes(o.state) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Withdraw this request?')) await post({ what: 'cancel' }) }) }, 'Withdraw'))))
}

function card(o, state, d) {
  const post = async (body) => { await api(`/orders/${o.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === o.id, ontoggle: (e) => { if (e.target.open) state.open = o.id } }, h('summary', {}, `${day(o.date)} · ${o.cake} · ${o.flavour} · ${o.name} `, badge(o.state, o.state === 'confirmed' ? 'good' : 'warn')), o.avoid && h('p', { class: 'error' }, `Allergies: ${o.avoid}`), h('p', {}, `${o.message} · ${o.delivery ? `deliver to ${o.address}` : 'collects'} · ${o.email}`),
    o.state !== 'confirmed' && form([h('div', { class: 'row' }, field('Price', input('quote', { type: 'number', step: '0.01', value: (o.quote ?? o.price + (o.delivery ? d.delivery : 0)) / 100 })), field('Note', input('note')))], 'Send price', (v) => post({ what: 'quote', quote: toCents(v.quote), note: v.note })),
    o.state === 'confirmed' && [h('p', {}, `${money(o.paid, d.currency)} of ${money(o.quote, d.currency)} paid`), o.paid < o.quote && form([field('Payment received', input('amount', { type: 'number', step: '0.01', value: ((o.paid ? o.quote - o.paid : o.deposit) / 100) }))], 'Record payment', (v) => post({ what: 'paid', amount: toCents(v.amount) })), h('button', { onclick: guard(() => post({ what: 'done' })) }, 'Handed over')],
    h('button', { class: 'ghost', onclick: guard(async () => { const note = prompt('Reason, shown to the customer'); if (note) await post({ what: 'decline', note }) }) }, 'Decline'))
}

const admin = () => shell({ root, appName: 'Tamsin Bakes', screens: {
  requests: { label: 'Requests', async render(state) { const d = await api('/bakes'); const list = d.orders.filter((o) => o.state !== 'confirmed'); return [head('Requests'), list.map((o) => card(o, state, d)), !list.length && h('p', { class: 'muted' }, 'Nothing waiting for a price.')] } },
  bake: { label: 'Bake list', async render(state) { const d = await api('/bakes'); const list = d.orders.filter((o) => o.state === 'confirmed'); return [head('Bake list'), h('div', { class: 'card' }, bars(`Orders held each week (limit ${d.perWeek})`, d.weeks.map((w) => ({ name: w.week.slice(5), value: w.taken })))), list.map((o) => card(o, state, d)), !list.length && h('p', { class: 'muted' }, 'No confirmed orders yet.')] } },
  menu: { label: 'Menu', owner: true, async render(state) { const d = await api('/bakes'); return [head('Menu'), d.cakes.map((c) => h('details', { class: 'card' }, h('summary', {}, `${c.name} · ${money(c.price, d.currency)}${c.open ? '' : ' · off'}`), form([field('Price', input('price', { type: 'number', value: c.price / 100 })), field('Allergens', input('allergens', { value: c.allergens })), field('Days notice', input('notice', { type: 'number', value: c.notice })), h('label', { class: 'row' }, input('open', { type: 'checkbox', checked: !!c.open }), 'On the menu')], 'Save', async (v) => { await api(`/cakes/${c.id}`, 'POST', { ...v, price: toCents(v.price), open: !!v.open }); await state.show() })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('cake')) guard(() => cakePage(q.get('cake')))()
else guard(site)()
