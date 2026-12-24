import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const contains = (d) => d.allergens ? `Contains ${d.allergens}` : 'No listed allergens'
const dish = (d, extra) => h('li', {}, h('strong', {}, d.name), h('span', {}, `${d.course}${d.vegan ? ' · vegan' : ''} · ${contains(d)}`), extra)

async function site() {
  const s = await api('/public/kitchen')
  const out = h('p', { class: 'figure', 'aria-live': 'polite' })
  const price = (v) => { out.textContent = money(s.styles[v.style].fee + s.styles[v.style].head * Number(v.heads || 0), s.currency) }
  const quote = form([field('Occasion', select('occasion', s.occasions.map((o) => [o, o]))), field('Service', select('style', Object.entries(s.styles).map(([n, x]) => [n, `${n}, ${money(x.head, s.currency)} a head`]))), h('div', { class: 'row' }, field('People', input('heads', { type: 'number', min: 8, max: 200, value: 30, required: true })), field('Vegetarians', input('veg', { type: 'number', min: 0, value: 4 }))), field('Date', input('date', { type: 'date', min: s.earliest, required: true })), field('Where', input('place', { required: true })), field('Allergies we must know', input('allergies')), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Request a quote', async (v) => { const r = await api('/public/events', 'POST', v); location.href = `/?feast=${r.token}` })
  quote.addEventListener('input', () => price(Object.fromEntries(new FormData(quote))))
  price({ style: 'Delivered', heads: 30 })
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'centre' }, h('h1', {}, 'Food people ask about afterwards'), h('p', {}, 'A catering kitchen that cooks from the week\'s market and labels every allergen on every dish.'), h('a', { class: 'cta', href: '#quote' }, 'Request a quote'), h('div', { class: 'marquee', 'aria-hidden': 'true' }, h('div', {}, [...s.occasions, ...s.occasions].map((t) => h('span', {}, t))))),
      h('section', { id: 'menu' }, h('h2', {}, 'This week'), h('ul', { class: 'menu' }, s.dishes.map((d) => dish(d)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Numbers and date', 'Tasting for bigger days', 'We cook and clear'].map((x) => h('li', {}, x)))),
      h('section', { id: 'quote', class: 'card' }, h('h2', {}, 'Your quote'), out, quote),
      h('footer', {}, h('a', { href: '/?admin' }, 'Kitchen sign-in'))),
    h('aside', {}, h('strong', {}, s.kitchen), h('a', { href: '#menu' }, 'Menu'), h('a', { href: '#how' }, 'How'), h('a', { href: '#quote' }, 'Quote'), h('a', { href: `tel:${s.phone}` }, s.phone))))
}

async function feastPage(token, given) {
  const e = given ?? await api('/public/feast/' + token)
  const post = async (body) => feastPage(token, await api('/public/feast/' + token, 'POST', body))
  const open = ['asked', 'booked'].includes(e.state) && !e.locked
  const boxes = e.dishes.map((d) => [d, h('input', { type: 'checkbox', checked: e.picked.includes(d.id) })])
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, e.kitchen), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, e.occasion), badge({ asked: 'quote', booked: 'booked', served: 'served', declined: 'not available' }[e.state], e.state === 'declined' ? 'bad' : 'good')), h('p', {}, `${day(e.date)} · ${e.place} · ${e.style}`), h('p', {}, `${e.heads} people, ${e.veg} vegetarian${e.allergies ? ` · ${e.allergies}` : ''}`), h('p', { class: 'figure' }, money(e.total, e.currency)), h('p', {}, e.state === 'asked' ? `Twenty percent holds the date` : `Paid ${money(e.paid, e.currency)}`), e.tasting && h('p', {}, `Tasting ${day(e.tasting)}`), e.tastingOffered && !e.tasting && h('p', { class: 'muted' }, 'A tasting comes with a day this size. We will suggest a date.')),
    h('div', { class: 'card stack' }, h('h2', {}, 'Your menu'), h('ul', { class: 'menu' }, e.menu.map((d) => dish(d))), !e.menu.length && h('p', { class: 'muted' }, 'Nothing chosen yet.'), open && h('div', { class: 'stack' }, h('h3', {}, 'Choose up to six'), boxes.map(([d, box]) => h('label', { class: 'row' }, box, `${d.name} (${contains(d).toLowerCase()})`)), h('button', { class: 'primary', onclick: guard(() => post({ what: 'menu', dishes: boxes.filter(([, b]) => b.checked).map(([d]) => d.id) })) }, 'Save menu'))),
    open && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('People', input('heads', { type: 'number', value: e.heads })), field('Vegetarians', input('veg', { type: 'number', value: e.veg }))), field('Allergies', input('allergies', { value: e.allergies }))], 'Change numbers', (v) => post({ what: 'numbers', ...v }))),
    e.locked && h('p', {}, `Within a week of the day: ring ${e.phone} to change anything.`)))
}

function card(e, state, d) {
  const post = async (body) => { await api(`/events/${e.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === e.id, ontoggle: (x) => { if (x.target.open) state.open = e.id } }, h('summary', {}, `${day(e.date)} · ${e.name} · ${e.heads} heads `, badge(e.state, e.state === 'asked' ? 'warn' : 'good')), h('p', { class: 'muted' }, `${e.occasion} · ${e.style} · ${e.place} · ${e.phone} · ${e.email}`), h('p', {}, `${e.veg} vegetarian · ${money(e.total, d.currency)}, paid ${money(e.paid, d.currency)}`), e.allergies && h('p', { class: 'error' }, `Allergies: ${e.allergies}`), h('ul', { class: 'menu' }, e.menu.map((x) => dish(x))),
    e.state !== 'served' && [e.paid < e.total && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })), e.heads >= 50 && form([field('Tasting date', input('date', { type: 'date', min: d.today, value: e.tasting ?? '', required: true }))], 'Set tasting', (v) => post({ what: 'tasting', ...v })), h('div', { class: 'row' }, e.state === 'booked' && e.date <= d.today && h('button', { class: 'primary', onclick: guard(() => post({ what: 'served' })) }, 'Served'), e.state === 'asked' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Turn this one down?')) await post({ what: 'decline' }) }) }, 'Decline'))])
}

const admin = () => shell({ root, appName: 'Willow and Rye Catering', screens: {
  events: { label: 'Events', async render(state) { const d = await api('/pass'); return [head('Events'), d.events.map((e) => card(e, state, d)), !d.events.length && h('p', { class: 'muted' }, 'No enquiries yet.')] } },
  dishes: { label: 'Dishes', async render(state) { const d = await api('/pass'); const post = async (path, body) => { await api(path, 'POST', body); await state.show() }; return [head('Dishes'), d.dishes.map((x) => h('div', { class: 'card row between' }, `${x.name} · ${x.course} · ${contains(x)}`, h('button', { onclick: guard(() => post(`/dishes/${x.id}`, { live: !x.live })) }, x.live ? `Take off ${x.name}` : `Put back ${x.name}`))), h('div', { class: 'card' }, form([field('Dish', input('name', { required: true })), field('Course', select('course', ['Start', 'Main', 'Sweet'].map((c) => [c, c]))), field('Allergens', input('allergens')), h('label', { class: 'row' }, input('vegan', { type: 'checkbox' }), 'Vegan'), h('label', { class: 'row' }, input('checked', { type: 'checkbox' }), 'I have checked the allergens')], 'Add dish', (v) => post('/dishes', { ...v, vegan: !!v.vegan, checked: !!v.checked })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('feast')) guard(() => feastPage(q.get('feast')))()
else guard(site)()
