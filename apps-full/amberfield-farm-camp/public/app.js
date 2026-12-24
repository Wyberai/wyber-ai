import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const next = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const field_ = () => { const d = h('div', { class: 'field', 'aria-hidden': 'true' }, h('b'), [0, 1, 2].map((i) => h('i', { style: `--i:${i}` }))); return d }

async function site() {
  const s = await api('/public/farm')
  const found = h('div', { class: 'found', 'aria-live': 'polite' })
  const take = (k, q) => swap(found, h('div', { class: 'card' }, h('h3', {}, `${k.name} · ${k.nights} nights · ${money(k.total, s.currency)}`), form([h('div', { class: 'row' }, field('Adults', input('adults', { type: 'number', min: 1, max: 6, value: Math.min(2, Number(q.party)) })), field('Children', input('children', { type: 'number', min: 0, max: 5, value: Math.max(0, Number(q.party) - 2) }))), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true }))], 'Book it', async (v) => { const r = await api('/public/bookings', 'POST', { ...v, kind: k.id, arrive: q.arrive, leave: q.leave }); location.href = `/?stay=${r.token}` })))
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'stacked' }, field_(), h('h1', {}, 'Feed the lambs before breakfast'), h('p', {}, 'A working sheep farm where guests are welcome on the morning round and wellies are lent free.'), h('a', { class: 'cta', href: '#stay' }, 'Book a stay')),
      h('section', { id: 'where' }, h('h2', {}, 'Where you sleep'), h('ul', { class: 'rows' }, s.stays.map((k) => h('li', {}, h('strong', {}, k.name), h('span', {}, `sleeps ${k.sleeps}`), h('b', {}, `${money(k.night, s.currency)} a night`))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose dates', 'Arrive after three', 'Join the morning round'].map((x) => h('li', {}, x)))),
      h('section', { id: 'stay', class: 'card' }, h('h2', {}, 'Choose dates'), form([h('div', { class: 'row' }, field('Arrive', input('arrive', { type: 'date', min: s.today, value: next(s.today, 14), required: true })), field('Leave', input('leave', { type: 'date', min: s.today, value: next(s.today, 16), required: true })), field('People', input('party', { type: 'number', min: 1, max: 6, value: 2 })))], 'What is free?', async (q) => { const list = await api('/public/free?' + new URLSearchParams(q)); swap(found, list.length ? list.map((k) => h('button', { class: 'pick', onclick: () => take(k, q) }, h('strong', {}, k.name), h('span', {}, money(k.total, s.currency)))) : h('p', {}, 'Nothing free for those nights.')) }), found),
      h('footer', {}, h('a', { href: '/?admin' }, 'Farmhouse sign-in'))),
    h('aside', {}, h('strong', {}, s.farm), h('a', { href: '#where' }, 'Sleep'), h('a', { href: '#how' }, 'How'), h('a', { href: '#stay' }, 'Book'), h('a', { href: `tel:${s.phone}` }, s.phone))))
}

async function stayPage(token, given) {
  const s = given ?? await api('/public/stay/' + token)
  const post = async (body) => stayPage(token, await api('/public/stay/' + token, 'POST', body))
  const open = s.state === 'booked' || s.state === 'here'
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.farm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, s.kind), badge({ booked: 'booked', here: 'you are here', gone: 'come again', cancelled: 'cancelled' }[s.state], s.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${day(s.arrive)} to ${day(s.leave)} · ${s.people} people · ${money(s.total, s.currency)}`)),
    open && h('div', { class: 'card stack' }, h('h2', {}, 'Morning round, 7.30'), s.mornings.map((m) => h('div', { class: 'stack morning' }, h('div', { class: 'row between' }, h('strong', {}, day(m.date)), badge(m.people ? `${m.people} of you going` : `${m.left} places`, m.people ? 'good' : '')), m.note && h('p', { class: 'muted' }, m.note), m.date > s.today && form([h('div', { class: 'row' }, field(`People on ${day(m.date)}`, input('people', { type: 'number', min: 0, max: s.people, value: m.people })), field('Welly sizes', input('wellies', { value: m.wellies, placeholder: 'UK 5, child 11' })))], 'Save', (v) => post({ what: 'round', date: m.date, ...v }))))),
    open && form([field('Roughly when will you arrive?', input('arriving', { value: s.arriving, required: true }))], 'Tell the farm', (v) => post({ what: 'arriving', ...v })),
    s.state === 'booked' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel your stay?')) await post({ what: 'cancel' }) }) }, 'Cancel'), h('p', { class: 'muted' }, `Wash hands after the animals. Ring ${s.phone}.`)))
}

const admin = () => shell({ root, appName: 'Amberfield Farm Camp', screens: {
  round: { label: 'Round', async render(state) { const d = await api('/farmhouse'); return [head('Morning round'), d.rounds.map((r) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, day(r.date)), badge(`${8 - r.left} of 8`)), r.parties.map((p) => h('p', {}, `${p.name} (${p.kind}) · ${p.people}${p.wellies ? ` · wellies ${p.wellies}` : ''}`)), form([field(`Note for ${day(r.date)}`, input('note', { value: r.note, required: true }))], 'Save note', async (v) => { await api('/notes', 'POST', { date: r.date, ...v }); await state.show() })))] } },
  guests: { label: 'Guests', async render(state) {
    const d = await api('/farmhouse')
    const act = (b, what, label) => h('button', { onclick: guard(async () => { await api(`/bookings/${b.id}`, 'POST', { what }); await state.show() }) }, label)
    return [head('Guests'), d.bookings.map((b) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${day(b.arrive)} · ${b.name} · ${b.kind_name}`), badge(b.state, b.state === 'here' ? 'good' : 'warn')), h('p', { class: 'muted' }, `to ${day(b.leave)} · ${b.adults} + ${b.children} · ${b.phone} · ${money(b.total, d.currency)}${b.arriving ? ` · arriving ${b.arriving}` : ''}`), h('div', { class: 'row' }, b.state === 'booked' && b.arrive <= d.today && act(b, 'arrived', 'Arrived'), b.paid ? badge('paid', 'good') : act(b, 'paid', 'Paid'), b.state === 'here' && act(b, 'left', 'Gone home')))), !d.bookings.length && h('p', { class: 'muted' }, 'No stays booked.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('stay')) guard(() => stayPage(q.get('stay')))()
else guard(site)()
