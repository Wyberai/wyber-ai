import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const next = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const sea = () => h('div', { class: 'sea', 'aria-hidden': 'true' }, h('b'), h('i'), h('i'), h('i'))

async function site() {
  const s = await api('/public/inn')
  const found = h('div', { class: 'found', 'aria-live': 'polite' })
  const book = (room, q) => swap(found, h('div', { class: 'card' }, h('h3', {}, `${room.name} · ${room.nights} nights · ${money(room.total, s.currency)}`), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true }))], 'Ask for this room', async (v) => { const r = await api('/public/stays', 'POST', { ...q, ...v, room: room.id }); location.href = `/?stay=${r.token}` })))
  const notes = ['Harbour double', 'Garden twin', 'Family room', 'Snug single', 'Attic suite', 'Dog friendly', 'Sunday package', 'Winter midweek']
  swap(root, h('div', { class: 'site' },
    h('header', { class: 'top' }, h('strong', {}, s.inn), h('nav', {}, h('a', { href: '#rooms' }, 'Rooms'), h('a', { href: '#stay' }, 'Stay'), h('a', { href: `tel:${s.phone}` }, s.phone))),
    h('section', { class: 'giant' }, h('h1', {}, 'Six rooms above a proper pub'), h('p', {}, 'A two hundred year old inn with a fire, six rooms and a kitchen that buys from the boats.'), h('a', { class: 'cta', href: '#stay' }, 'Reserve a room'), sea()),
    h('div', { class: 'marquee' }, h('div', {}, notes.concat(notes).map((n, i) => h('span', { 'aria-hidden': String(i >= notes.length) }, n)))),
    h('section', { id: 'rooms' }, h('h2', {}, 'The rooms'), h('div', { class: 'rooms' }, s.rooms.map((r) => h('div', { class: 'card' }, h('strong', {}, r.name), h('p', {}, `${r.view} side · sleeps ${r.sleeps}${r.dogs ? ' · dogs welcome' : ''}`), h('b', {}, `from ${money(r.rate, s.currency)}`))))),
    h('section', { id: 'stay' }, h('h2', {}, 'Pick your nights'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Arrive', input('arrive', { type: 'date', min: s.today, value: next(s.today, 7), required: true })), field('Leave', input('leave', { type: 'date', min: s.today, value: next(s.today, 9), required: true })), field('Guests', input('guests', { type: 'number', min: 1, max: 4, value: 2 }))), h('label', { class: 'row' }, input('dog', { type: 'checkbox' }), 'Bringing a dog'), h('label', { class: 'row' }, input('sunday', { type: 'checkbox' }), 'Sunday lunch package')], 'See free rooms', async (v) => { const q = { arrive: v.arrive, leave: v.leave, guests: v.guests, dog: v.dog ? '1' : '0', sunday: v.sunday ? '1' : '0' }; const rooms = await api('/public/free?' + new URLSearchParams(q)); swap(found, rooms.length ? rooms.map((r) => h('button', { class: 'pick', onclick: () => book(r, q) }, h('strong', {}, r.name), h('span', {}, `${money(r.total, s.currency)} for ${r.nights} nights`))) : h('p', {}, 'Nothing free for those nights.')) })), found),
    h('footer', {}, h('a', { href: '/?admin' }, 'Innkeeper sign-in'))))
}

async function stayPage(token, given) {
  const s = given ?? await api('/public/stay/' + token)
  const post = async (body) => stayPage(token, await api('/public/stay/' + token, 'POST', body))
  const open = ['asked', 'confirmed'].includes(s.state)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.inn), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, s.room), badge({ asked: 'waiting for us', confirmed: 'confirmed', in: 'you are here', gone: 'thank you', cancelled: 'cancelled' }[s.state], s.state === 'cancelled' ? 'bad' : s.state === 'asked' ? 'warn' : 'good')), h('p', {}, `${day(s.arrive)} to ${day(s.leave)} · ${s.guests} guests${s.dog ? ' · with a dog' : ''}`), h('p', { class: 'figure' }, money(s.total, s.currency)), h('p', { class: 'muted' }, `Pay at the inn. Ring ${s.phone}.`)),
    open && form([field('Breakfast wishes or allergies', input('breakfast', { value: s.breakfast, maxlength: 300 }))], 'Tell the kitchen', (v) => post({ what: 'breakfast', ...v })),
    open && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel your stay?')) await post({ what: 'cancel' }) }) }, 'Cancel stay')))
}

const admin = () => shell({ root, appName: 'Kite and Anchor Inn', screens: {
  desk: { label: 'Desk', async render(state) {
    const d = await api('/desk')
    const act = (s, what, label) => h('button', { onclick: guard(async () => { await api(`/stays/${s.id}`, 'POST', { what }); await state.show() }) }, label)
    return [head('Desk'), d.stays.map((s) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${day(s.arrive)} · ${s.name} · ${s.room_name}`), badge(s.state, s.state === 'asked' ? 'warn' : 'good')), h('p', { class: 'muted' }, `to ${day(s.leave)} · ${s.guests} guests${s.dog ? ' · dog' : ''} · ${s.phone} · ${money(s.total, d.currency)}`), h('div', { class: 'row' }, s.state === 'asked' && [act(s, 'confirm', 'Confirm'), act(s, 'decline', 'Decline')], s.state === 'confirmed' && s.arrive <= d.today && act(s, 'in', 'Check in'), s.state !== 'asked' && !s.paid && act(s, 'paid', 'Paid'), s.paid && badge('paid', 'good'), s.state === 'in' && act(s, 'out', 'Check out')))), !d.stays.length && h('p', { class: 'muted' }, 'No stays coming.')]
  } },
  rooms: { label: 'Rooms', async render(state) {
    const d = await api('/desk')
    const post = async (r, body) => { await api(`/rooms/${r}`, 'POST', body); await state.show() }
    return [head('Rooms'), h('div', { class: 'card chart' }, d.chart.map((r) => h('div', { class: 'line' }, h('span', {}, r.name), h('span', { class: 'cells' }, r.cells.map((c, i) => h('i', { class: c ? 'taken' : '', title: `${day(d.days[i])}: ${c ? 'taken' : 'free'}` }))), r.clean ? badge('ready', 'good') : h('button', { onclick: guard(() => post(r.id, { what: 'clean' })) }, 'Cleaned')))), h('h2', {}, 'Close a night'), form([field('Room', h('select', { name: 'room' }, d.chart.map((r) => h('option', { value: r.id }, r.name)))), field('Date', input('date', { type: 'date', min: d.today, required: true })), field('Why', input('why', { required: true }))], 'Close', (v) => post(v.room, { what: 'close', date: v.date, why: v.why }))]
  } },
  breakfast: { label: 'Breakfast', async render() { const d = await api('/desk'); return [head('Breakfast this morning'), d.breakfasts.map((b) => h('div', { class: 'card' }, `${b.room} · ${b.guests} covers · ${b.name}${b.breakfast ? ` · ${b.breakfast}` : ''}`)), h('p', {}, `${d.breakfasts.reduce((n, b) => n + b.guests, 0)} covers in all`)] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('stay')) guard(() => stayPage(q.get('stay')))()
else guard(site)()
