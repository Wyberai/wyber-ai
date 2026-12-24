import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const lamp = () => h('div', { class: 'lamp', 'aria-hidden': 'true' }, h('i'), h('b'), h('u'))
const stars = (n) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n))

async function site() {
  const d = await api('/public/walks')
  const walk = select('walk', d.walks.map((w) => [w.id, w.name]), d.walks[0].id), date = h('select', { name: 'date', 'aria-label': 'Date', required: true })
  const load = () => date.replaceChildren(...d.walks.find((w) => w.id === walk.value).dates.filter((s) => s.left > 0).map((s) => h('option', { value: s.date }, `${day(s.date)} · ${s.left} places`)))
  walk.addEventListener('change', load); load()
  const pick = (w) => { walk.value = w.id; load(); document.getElementById('reserve').scrollIntoView({ behavior: 'smooth' }) }
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, d.company), h('a', { href: '#walks' }, 'Walks'), h('a', { href: '#how' }, 'How it works'), h('a', { href: '#reserve' }, 'Reserve'), h('span', {}, d.meet)),
    h('main', {},
      h('section', { class: 'mosaic' }, h('div', { class: 'tile words' }, h('h1', {}, 'The old town, told by someone who lives in it'), h('p', {}, 'Guides born within a mile of the fountain, groups of twelve at most and a route that changes with the season.'), h('a', { class: 'cta', href: '#reserve' }, 'Reserve a place')), h('div', { class: 'tile tall' }, lamp()), h('div', { class: 'tile' }, h('b', {}, '12'), h('span', {}, 'at most')), h('div', { class: 'tile' }, h('b', {}, String(d.walks.length)), h('span', {}, 'walks'))),
      h('section', { id: 'walks' }, h('h2', {}, 'Walks'), h('div', { class: 'tilts' }, d.walks.map((w) => h('button', { class: 'tilt', onclick: () => pick(w) }, h('small', {}, `${w.length} · ${w.time}`), h('strong', {}, w.name), h('span', {}, w.blurb), h('b', {}, w.private ? `${money(w.price, d.currency)} per group` : `${money(w.price, d.currency)} · child ${money(w.child, d.currency)}`), w.count > 0 && h('em', { title: `${w.count} review(s)` }, `${stars(w.stars)} ${w.stars} (${w.count})`), w.reviews.map((r) => h('q', {}, r.review)))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a walk', 'Meet at the fountain', 'Small groups only'].map((x) => h('li', {}, x)))),
      h('section', { id: 'reserve', class: 'card' }, h('h2', {}, 'Reserve a place'), form([field('Walk', walk), field('Date', date), h('div', { class: 'row two' }, field('Adults', input('adults', { type: 'number', min: 1, max: 12, value: 2 })), field('Children', input('children', { type: 'number', min: 0, max: 12, value: 0 }))), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Reserve a place', async (v) => { if (!v.date) throw new Error('No dates free for that walk'); const r = await api('/public/tickets', 'POST', v); location.href = `/?ticket=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Guide sign-in')))))
}

async function ticketPage(token, given) {
  const t = given ?? await api('/public/ticket/' + token)
  const post = async (body) => ticketPage(token, await api('/public/ticket/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, t.company), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, t.walk), badge(t.state === 'seen' ? 'walked' : t.state, t.state === 'booked' || t.state === 'seen' ? 'good' : 'bad')), h('p', {}, `${day(t.date)} at ${t.time} · ${t.meet}`), h('p', {}, `${t.adults} adult(s), ${t.children} child(ren) · ${money(t.total, t.currency)}`), t.guide && h('p', {}, `Your guide is ${t.guide}.`), t.state === 'booked' && h('p', { class: 'code' }, t.code), t.state === 'booked' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel your places?')) await post({ what: 'cancel' }) }) }, 'Cancel')),
    t.state === 'seen' && h('div', { class: 'card' }, h('h2', {}, 'How was it?'), form([field('Stars', select('stars', [5, 4, 3, 2, 1].map((n) => [n, stars(n)]), t.stars ?? 5)), field('A line or two', input('review', { value: t.review, maxlength: 500 }))], t.stars ? 'Update review' : 'Send review', (v) => post({ what: 'review', ...v })))))
}

const admin = () => shell({ root, appName: 'Cobblestone Tours', screens: {
  door: { label: 'Fountain', async render(state) {
    const d = await api('/guides')
    const result = h('p', { class: 'figure', role: 'status' }, state.seen ?? '')
    state.seen = ''
    return [head('At the fountain'), h('div', { class: 'card' }, form([field('Ticket code', input('code', { required: true, autocomplete: 'off', maxlength: 5 }))], 'Check in', async (v) => { const r = await api('/checkin', 'POST', v); state.seen = `${r.name}: ${r.people} in`; await state.show() }), result), d.outings.map((o) => h('details', { class: 'card', open: state.open === o.walk + o.date || o.date === d.today, ontoggle: (e) => { if (e.target.open) state.open = o.walk + o.date } }, h('summary', {}, `${day(o.date)} ${o.time} · ${o.name} · ${o.tickets.reduce((n, t) => n + t.adults + t.children, 0)} people `, o.guide ? badge(o.guide, 'good') : badge('no guide', 'warn')), o.tickets.map((t) => h('div', { class: 'row between' }, `${t.name} · ${t.adults}+${t.children} · ${money(t.total, d.currency)}`, badge(t.state === 'seen' ? 'here' : t.code, t.state === 'seen' ? 'good' : ''))), h('div', { class: 'row' }, h('button', { onclick: guard(async () => { await api('/outings/guide', 'POST', { walk: o.walk, date: o.date }); await state.show() }) }, 'I will lead'), state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { const why = prompt('Why is it called off? Everyone booked is told.'); if (why === null) return; await api('/outings/cancel', 'POST', { walk: o.walk, date: o.date, why }); await state.show() }) }, 'Call off')))), !d.outings.length && h('p', { class: 'muted' }, 'No bookings in the next two weeks.')]
  } },
  walks: { label: 'Walks', owner: true, async render(state) { const d = await api('/guides'); return [head('Walks'), d.walks.map((w) => h('details', { class: 'card' }, h('summary', {}, `${w.name} · ${money(w.price, d.currency)}`), form([field('Price', input('price', { type: 'number', value: w.price / 100 })), field('Child price', input('child', { type: 'number', value: w.child / 100 })), field('Description', input('blurb', { value: w.blurb }))], 'Save', async (v) => { await api(`/walks/${w.id}`, 'POST', { price: toCents(v.price), child: toCents(v.child), blurb: v.blurb }); await state.show() })))] } },
  reviews: { label: 'Reviews', async render(state) { const d = await api('/guides'); return [head('Reviews'), d.reviews.map((r) => h('div', { class: 'card row between' }, `${r.walk} · ${stars(r.stars)} ${r.review}`, state.me.role === 'owner' && h('button', { onclick: guard(async () => { await api(`/reviews/${r.id}`, 'POST', {}); await state.show() }) }, r.shown ? 'Hide' : 'Show'))), !d.reviews.length && h('p', { class: 'muted' }, 'No reviews yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('ticket')) guard(() => ticketPage(q.get('ticket')))()
else guard(site)()
