import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

async function site() {
  const s = await api('/public/yard')
  const booking = h('div', { id: 'booking', 'aria-live': 'polite' })
  const take = (r) => { swap(booking, h('div', { class: 'card stack' }, h('h3', {}, `${r.kind}, ${day(r.date)} at ${r.time}`), form([field('Rider', input('rider', { required: true })), h('div', { class: 'row' }, field('Age', input('age', { type: 'number', min: 5, max: 99, required: true })), field('Weight kg', input('kg', { type: 'number', min: 15, max: 150, required: true })), field('Riding', select('level', s.levels.map((l, i) => [i, l])))), field('Parent or guardian, if under 18', input('guardian')), field('Anything medical we should know', input('medical')), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book this ride', async (v) => { const x = await api('/public/riders', 'POST', { ...v, ride: r.id }); location.href = `/?ride=${x.token}` }))); booking.scrollIntoView({ behavior: 'smooth' }) }
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'giant' }, h('h1', {}, 'Calm horses, patient teaching'), h('div', { class: 'track', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('p', {}, 'A riding yard with horses chosen for their temper and lessons of four riders at most.'), h('a', { class: 'cta', href: '#rides' }, 'Book a ride')),
      h('section', { id: 'rides' }, h('h2', {}, 'Coming rides'), h('ul', { class: 'rows' }, s.rides.map((r) => h('li', {}, h('button', { disabled: !r.places, onclick: () => take(r) }, h('b', {}, `${day(r.date)} ${r.time}`), h('strong', {}, r.kind), h('span', {}, s.levels[r.level]), h('span', {}, money(r.price, s.currency)), badge(r.places ? `${r.places} of 4` : 'full', r.places ? 'good' : 'warn'))))), !s.rides.length && h('p', {}, 'The diary opens soon. Ring the yard.'), booking),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Meet your horse', 'Lesson in the school', 'Out on the bridleway'].map((x) => h('li', {}, x)))),
      h('section', {}, h('h2', {}, 'At the yard'), h('p', {}, 'First lesson, group hack, private lesson, pony day, jumping clinic, own a pony week, livery and beach ride. Wear boots with a heel; we lend hats.')),
      h('footer', {}, h('a', { href: '/?admin' }, 'Yard sign-in'))),
    h('aside', {}, h('strong', {}, s.yard), h('a', { href: '#rides' }, 'Rides'), h('a', { href: '#how' }, 'How'), h('a', { href: `tel:${s.phone}` }, s.phone))))
}

async function ridePage(token, given) {
  const b = given ?? await api('/public/ride/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, b.yard), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${b.rider}, ${b.kind}`), badge(b.state === 'riding' ? 'checked in' : b.state, b.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${day(b.date)} at ${b.time} · ${money(b.price, b.currency)}${b.paid ? ' paid' : ''}`), h('p', { class: 'horse' }, b.horse ? `Your horse: ${b.horse}` : `We are finding you a horse. Ring ${b.phone}.`), b.note && h('p', { class: 'error' }, b.note), h('p', {}, 'Arrive fifteen minutes early in boots with a heel and long trousers.'),
    b.canCancel && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this ride?')) await ridePage(token, await api(`/public/ride/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const admin = () => shell({ root, appName: 'Highfield Equestrian', screens: {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/tackroom')
    const post = async (b, body) => { await api(`/riders/${b.id}`, 'POST', body); await state.show() }
    return [head('Diary'), d.rides.map((r) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${day(r.date)} ${r.time} · ${r.kind} · ${r.teacher}`), badge(`${r.riders.length} of 4`)), r.riders.map((b) => h('div', { class: 'stack rider' }, h('p', {}, `${b.rider}, ${b.age}, ${b.kg} kg, ${d.levels[b.level]} on ${b.horse ?? 'no horse'}`), h('p', { class: 'muted' }, `${b.phone}${b.guardian ? ` · guardian ${b.guardian}` : ''}${b.medical ? ` · ${b.medical}` : ''}`), h('div', { class: 'row' }, b.state === 'booked' && r.date <= d.today && h('button', { onclick: guard(() => post(b, { what: 'hat' })) }, `Hat checked: ${b.rider}`), !b.paid && h('button', { class: 'ghost', onclick: guard(() => post(b, { what: 'paid' })) }, `Paid: ${b.rider}`), select(`h-${b.id}`, d.horses.map((x) => [x.name, x.name]), b.horse ?? '', { 'aria-label': `Horse for ${b.rider}`, onchange: guard((e) => post(b, { what: 'horse', horse: e.target.value })) })))), form([field(`Cancel ${r.kind} on ${day(r.date)} because`, input('why', { required: true }))], 'Cancel ride', async (v) => { await api(`/rides/${r.id}/off`, 'POST', v); await state.show() }))), !d.rides.length && h('p', { class: 'muted' }, 'Nothing in the diary.'),
      h('div', { class: 'card' }, h('h2', {}, 'Add a ride'), form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: d.today, required: true })), field('Time', input('time', { type: 'time', required: true }))), field('Kind of ride', input('kind', { required: true })), h('div', { class: 'row' }, field('From level', select('level', d.levels.map((l, i) => [i, l]))), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Teacher', input('teacher', { required: true })))], 'Add to diary', async (v) => { await api('/rides', 'POST', { ...v, price: toCents(v.price) }); await state.show() }))]
  } },
  horses: { label: 'Horses', async render(state) { const d = await api('/tackroom'); return [head('Horses'), d.horses.map((x) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${x.name} · up to ${x.max_kg} kg · ${d.levels[x.level]}`), badge(x.rest ? 'resting' : `${x.today} of ${x.per_day} today`, x.rest ? 'bad' : 'good')), x.note && h('p', {}, x.note), x.rest ? h('button', { onclick: guard(async () => { await api(`/horses/${x.name}/rest`, 'POST', { rest: false }); await state.show() }) }, `${x.name} back to work`) : form([field(`Rest ${x.name} because`, input('note', { required: true }))], 'Rest', async (v) => { const r = await api(`/horses/${x.name}/rest`, 'POST', { ...v, rest: true }); await state.show(); if (r.stuck) alert(`${r.stuck} rider(s) still need a horse`) })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('ride')) guard(() => ridePage(q.get('ride')))()
else guard(site)()
