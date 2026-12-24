import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const water = () => h('div', { class: 'water', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('b'))
const reading = (v, currency) => h('div', { class: 'reading' }, h('div', { class: 'row between' }, h('strong', {}, day(v.date)), badge(v.flags.length ? v.flags.join(', ') : 'all in range', v.flags.length ? 'warn' : 'good')), h('p', {}, `Chlorine ${v.chlorine} · pH ${v.ph} · alkalinity ${v.alkalinity}`), v.dosed && h('p', {}, `Dosed: ${v.dosed}`), v.note && h('p', {}, v.note), h('p', { class: 'muted' }, `${money(v.price, currency)}${v.paid ? ' · paid' : ''}`))

async function site() {
  const s = await api('/public/firm')
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, s.firm), h('a', { href: '#care' }, 'Care'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'), h('a', { href: `tel:${s.phone}` }, s.phone)),
    h('main', {},
      h('section', { class: 'centre' }, h('h1', {}, 'Blue water, no guesswork'), h('p', {}, 'A pool care round that leaves a written water reading every visit so you can see it was done.'), h('a', { class: 'cta', href: '#book' }, 'Book a visit'), water()),
      h('section', { id: 'care' }, h('h2', {}, 'What we do'), h('ul', { class: 'rows' }, ['Weekly clean', 'Spring opening', 'Winter cover', 'Pump repair', 'Liner patch', 'Chemical delivery', 'Hot tub refill', 'Safety cover'].map((x) => h('li', {}, x)))),
      h('section', { id: 'how' }, h('h2', {}, 'The round'), h('ol', { class: 'steps' }, ['Water test', 'Regular round', 'Report after each visit'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a visit'), form([field('Pool', select('kind', s.kinds.map((k) => [k, k]))), field('Roughly how many litres?', input('litres', { type: 'number', min: 300, value: 30000 })), field('What is going on?', input('about', { required: true, maxlength: 600 })), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for a water test', async (v) => { const r = await api('/public/pools', 'POST', v); location.href = `/?pool=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Team sign-in')))))
}

async function poolPage(token) {
  const p = await api('/public/pool/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.address), badge(p.state === 'round' ? 'on the round' : p.state === 'stopped' ? 'stopped' : 'test being arranged', p.state === 'round' ? 'good' : 'warn')), p.next && h('p', {}, `Next visit ${day(p.next)} · ${money(p.price, p.currency)}`), h('p', { class: 'muted' }, `Good ranges: chlorine ${p.ranges.chlorine.join(' to ')}, pH ${p.ranges.ph.join(' to ')}, alkalinity ${p.ranges.alkalinity.join(' to ')}.`)),
    p.visits.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Water reports'), p.visits.map((v) => reading(v, p.currency))), h('p', { class: 'muted' }, `Ring ${p.phone}.`)))
}

function card(p, state, d) {
  const post = async (body, url = `/pools/${p.id}`) => { await api(url, 'POST', body); await state.show() }
  const dec = (name, step) => input(name, { type: 'number', step, required: true })
  return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.address} · ${p.kind} · ${p.litres} L `, badge(p.state === 'round' ? `next ${day(p.next)}` : p.state, d.due.includes(p.id) ? 'warn' : ''), p.owing ? badge(`owes ${money(p.owing, d.currency)}`, 'warn') : null), h('p', { class: 'muted' }, `${p.name} · ${p.phone} · ${p.about}`), p.access && h('p', {}, `Access: ${p.access}`), p.last && reading(p.last, d.currency),
    p.state === 'round' && form([h('div', { class: 'row' }, field('Chlorine', dec('chlorine', '0.1')), field('pH', dec('ph', '0.1')), field('Alkalinity', dec('alkalinity', '1'))), field('What you dosed', input('dosed')), field('Note for the owner', input('note'))], 'Record visit', (v) => post({ what: 'visit', ...v })),
    p.state !== 'round' && form([h('div', { class: 'row' }, field('Day', select('weekday', DAYS.map((n, i) => [String(i), n]), '1')), field('Every (weeks)', input('every', { type: 'number', min: 1, max: 8, value: 1 })), field('Price per visit', input('price', { type: 'number', step: '0.01', required: true }))), field('Gate code or access', input('access'))], 'Add to round', (v) => post({ what: 'round', ...v, price: toCents(v.price) })),
    h('div', { class: 'row' }, p.state === 'round' && h('button', { onclick: guard(() => post({ what: 'skip' })) }, 'Skip once'), p.owing > 0 && h('button', { onclick: guard(() => post({}, `/pools/${p.id}/paid`)) }, 'Paid'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Stop visiting this pool?')) await post({ what: 'stop' }) }) }, 'Stop')))
}

const admin = () => shell({ root, appName: 'Clearwater Pools', screens: {
  today: { label: 'Today', async render(state) { const d = await api('/round'); const due = d.pools.filter((p) => d.due.includes(p.id)); return [head('Due today'), due.map((p) => card(p, state, d)), !due.length && h('p', { class: 'muted' }, 'Nothing due today.'), h('h2', {}, 'Water to watch'), d.watch.map((w) => h('div', { class: 'card row between' }, `${w.address} · ${day(w.date)}`, badge(w.flags.join(', '), 'warn'))), !d.watch.length && h('p', { class: 'muted' }, 'All in range.')] } },
  pools: { label: 'Pools', async render(state) { const d = await api('/round'); return [head('Pools'), d.pools.map((p) => card(p, state, d)), !d.pools.length && h('p', { class: 'muted' }, 'No pools yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('pool')) guard(() => poolPage(q.get('pool')))()
else guard(site)()
