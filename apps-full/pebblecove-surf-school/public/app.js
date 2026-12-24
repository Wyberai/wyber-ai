import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const sea = () => h('div', { class: 'sea', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('b'))

async function site() {
  const s = await api('/public/bay')
  const lesson = select('lesson', s.lessons.map((l) => [l.id, l.name])), tide = h('select', { name: 'tide', 'aria-label': 'Tide', required: true })
  const load = () => { const list = s.tides.filter((t) => t.room[lesson.value] > 0); tide.replaceChildren(...list.map((t) => h('option', { value: t.id }, `${day(t.date)} ${t.time} · ${t.room[lesson.value]} places`))); if (!list.length) tide.replaceChildren(h('option', { value: '' }, 'No open sessions yet')) }
  lesson.addEventListener('change', load); load()
  const list = h('div', { class: 'stack' })
  const surfer = () => { const row = h('div', { class: 'surfer' }, input('sname', { required: true, placeholder: 'Name', 'aria-label': 'Surfer’s name' }), input('age', { type: 'number', min: 1, max: 99, required: true, placeholder: 'Age', 'aria-label': 'Age' }), select('size', s.sizes.map((x) => [x, `Suit ${x}`]), 'M'), input('medical', { placeholder: 'Medical notes, if any', 'aria-label': 'Medical notes' })); row.querySelector('select').setAttribute('aria-label', 'Wetsuit size'); list.append(row) }
  surfer()
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'stack-hero' }, h('p', { class: 'eyebrow' }, s.school), h('h1', {}, 'Stand up on the first morning'), h('p', {}, 'Qualified coaches on a gentle sandy bay, with warm wetsuits and hot showers included.'), h('a', { class: 'cta', href: '#book' }, 'Book a lesson'), sea()),
    h('section', { id: 'lessons' }, h('h2', {}, 'Lessons'), h('div', { class: 'tilts' }, s.lessons.map((l) => h('button', { class: 'tilt', onclick: () => { lesson.value = l.id; load(); document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, l.name), h('b', {}, money(l.price, s.currency)), h('span', {}, `age ${l.minage}+ · ${l.ratio === 1 ? 'one to one' : `${l.ratio} to a coach`}`))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a tide', 'Suit up with us', 'Surf with a coach'].map((x) => h('li', {}, x)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book a lesson'), form([field('Lesson', lesson), field('Tide', tide), h('h3', {}, 'Surfers'), list, h('button', { type: 'button', onclick: () => { if (list.children.length < 8) surfer() } }, 'Add another surfer'), h('label', { class: 'row' }, input('swim', { type: 'checkbox', required: true }), 'Everyone can swim 25 metres'), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book a lesson', async (v) => { if (!v.tide) throw new Error('No open session for that lesson yet'); const surfers = [...list.children].map((r) => { const [n, a, z, m] = r.querySelectorAll('input, select'); return { name: n.value, age: a.value, size: z.value, medical: m.value } }); const r = await api('/public/bookings', 'POST', { tide: v.tide, lesson: v.lesson, name: v.name, phone: v.phone, email: v.email, swim: !!v.swim, surfers }); location.href = `/?booking=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Coach sign-in'), h('span', {}, s.phone)),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#lessons' }, 'Lessons'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))))
}

async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  const soon = new Date(b.today + 'T12:00:00Z'); soon.setUTCDate(soon.getUTCDate() + 1)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, b.school), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, b.lesson), badge(b.state, b.state === 'booked' ? 'good' : 'bad')), h('p', {}, `${day(b.date)} at ${b.time}`), b.note && h('p', { class: 'error' }, b.note), b.surfers.map((s) => h('p', {}, `${s.name}, ${s.age}, suit ${s.size}`)), h('p', {}, `${money(b.total, b.currency)} to pay at the hut`), b.state === 'booked' && b.date > soon.toISOString().slice(0, 10) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this lesson?')) await bookingPage(token, await api('/public/booking/' + token, 'POST', {})) }) }, 'Cancel')), h('p', { class: 'muted' }, `Questions: ${b.phone}.`)))
}

const admin = () => shell({ root, appName: 'Pebblecove Surf School', screens: {
  beach: { label: 'Beach', async render(state) {
    const d = await api('/beach')
    return [head('Beach'), d.tides.map((t) => h('details', { class: 'card', open: state.open === t.id, ontoggle: (e) => { if (e.target.open) state.open = t.id } }, h('summary', {}, `${day(t.date)} ${t.time} · ${t.surfers.length} surfer(s) · ${t.used} of ${t.coaches} coaches `, t.state === 'off' ? badge('called off', 'bad') : null), t.suits.length > 0 && h('p', {}, `Suits: ${t.suits.map((s) => `${s.n} × ${s.size}`).join(', ')}`), t.surfers.map((s) => h('div', { class: 'row between' }, `${s.name} (${s.age}) · ${s.lesson} · ${s.booker} ${s.phone}`, s.medical ? badge(s.medical, 'bad') : null)), t.state === 'on' && h('button', { class: 'ghost', onclick: guard(async () => { const why = prompt('Why is it called off? Everyone booked is told.'); if (!why) return; await api(`/tides/${t.id}/off`, 'POST', { why }); await state.show() }) }, 'Call off'))), !d.tides.length && h('p', { class: 'muted' }, 'No sessions set. Add them under Tides.')]
  } },
  tides: { label: 'Tides', async render(state) {
    const d = await api('/beach')
    return [head('Tides'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: d.today, required: true })), field('In the water at', input('time', { type: 'time', value: '09:30' })), field('Coaches', input('coaches', { type: 'number', min: 1, max: 10, value: 2 })))], 'Add session', async (v) => { await api('/tides', 'POST', v); await state.show() })), d.tides.map((t) => h('p', {}, `${day(t.date)} ${t.time} · ${t.coaches} coaches${t.state === 'off' ? ' · off' : ''}`))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('booking')) guard(() => bookingPage(q.get('booking')))()
else guard(site)()
