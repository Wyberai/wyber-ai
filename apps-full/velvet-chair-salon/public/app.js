import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const next = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const area = (name, label) => h('textarea', { name, rows: 3, 'aria-label': label, required: true })
const scissors = () => { const d = h('div', { class: 'scissors', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 200 200"><g class="a"><path d="M100 100L172 52"/><path d="M100 100L40 140"/><circle cx="30" cy="148" r="16"/></g><g class="b"><path d="M100 100L172 148"/><path d="M100 100L40 60"/><circle cx="30" cy="52" r="16"/></g></svg>'; return d }

async function site() {
  const s = await api('/public/salon')
  const service = select('service', s.services.map((x) => [x.id, `${x.name} · ${x.minutes} min`])), who = select('stylist', s.stylists.map((x) => [x.id, `${x.name} · ${x.grade}`]))
  const date = input('date', { type: 'date', min: s.today, value: next(s.today, 3), required: true })
  const time = select('time', [['', 'Choose a day first']])
  const price = h('p', { class: 'figure', 'aria-live': 'polite' })
  const refresh = guard(async () => { const x = s.services.find((v) => v.id === service.value), w = s.stylists.find((v) => v.id === who.value); price.textContent = money(Math.round(x.price * s.grades[w.grade] / 100) * 100, s.currency); const times = await api('/public/slots?' + new URLSearchParams({ service: service.value, stylist: who.value, date: date.value })); swap(time, times.length ? times.map((t) => h('option', { value: t }, t)) : h('option', { value: '' }, 'Nothing free that day')) })
  for (const el of [service, who, date]) el.addEventListener('change', refresh)
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'flip-hero' }, scissors(), h('div', {}, h('p', { class: 'eyebrow' }, s.salon), h('h1', {}, 'Cuts that still work in three weeks'), h('p', {}, 'A five chair salon that books extra minutes for the talk before the scissors.'), h('a', { class: 'cta', href: '#book' }, 'Book your chair'))),
    h('section', { id: 'services' }, h('h2', {}, 'The menu'), h('div', { class: 'tilts' }, s.services.map((x) => h('button', { class: 'tilt', onclick: () => { service.value = x.id; refresh(); document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, x.name), h('span', {}, `from ${money(Math.round(x.price * 0.75 / 100) * 100, s.currency)}`))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose a time', 'A proper consultation', 'Aftercare you can follow'].map((x) => h('li', {}, x)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book your chair'), form([field('Service', service), field('With', who), h('div', { class: 'row' }, field('Day', date), field('Time', time)), price, field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book', async (v) => { if (!v.time) throw new Error('Choose a time'); const r = await api('/public/bookings', 'POST', v); location.href = `/?booking=${r.token}` }), h('p', { class: 'muted' }, `Colour needs a patch test 48 hours before. Ring ${s.phone}.`)),
    h('footer', {}, h('a', { href: '/?admin' }, 'Salon sign-in')),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#services' }, 'Menu'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))))
  refresh()
}

async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, b.salon), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, b.service), badge(b.state, b.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${day(b.date)} at ${b.time} with ${b.stylist}`), h('p', { class: 'figure' }, money(b.price, b.currency))), b.care && h('div', { class: 'card' }, h('h2', {}, 'Aftercare'), h('p', {}, b.care)), b.state === 'booked' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this appointment?')) await bookingPage(token, await api('/public/booking/' + token, 'POST', { what: 'cancel' })) }) }, 'Cancel'), h('p', { class: 'muted' }, `Ring ${b.phone}.`)))
}

const admin = () => shell({ root, appName: 'Velvet Chair Salon', screens: {
  book: { label: 'Book', async render(state) {
    const d = await api('/book' + (state.date ? `?date=${state.date}` : ''))
    const post = async (b, body) => { await api(`/bookings/${b.id}`, 'POST', body); await state.show() }
    const pick = h('input', { type: 'date', value: d.date, 'aria-label': 'Day', onchange: (e) => { state.date = e.target.value; state.show() } })
    return [head('Appointment book'), pick, h('p', {}, `Done today: ${money(d.takings, d.currency)}`), d.bookings.map((b) => h('details', { class: 'card', open: state.open === b.id, ontoggle: (e) => { if (e.target.open) state.open = b.id } }, h('summary', {}, `${b.time} · ${b.stylist} · ${b.name} · ${b.service} `, badge(b.state, b.state === 'done' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${b.email} · ${b.minutes} min · ${money(b.price, d.currency)}`), b.formula && h('p', {}, `Last formula: ${b.formula}`), b.state === 'booked' && [form([field('Aftercare', area('care', 'Aftercare')), b.colour ? field('Colour formula', input('formula', { value: b.formula })) : null], 'Done', (v) => post(b, { what: 'done', ...v })), h('div', { class: 'row' }, h('button', { onclick: guard(() => post(b, { what: 'noshow' })) }, 'No show'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel and tell them?')) await post(b, { what: 'cancel' }) }) }, 'Cancel'))])), !d.bookings.length && h('p', { class: 'muted' }, 'Nothing booked that day.')]
  } },
  clients: { label: 'Clients', async render(state) { const d = await api('/book'); return [head('Clients'), h('div', { class: 'card' }, h('h2', {}, 'Record a patch test'), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Tested today', async (v) => { await api('/patch', 'POST', v); await state.show() })), d.clients.map((c) => h('div', { class: 'card row between' }, `${c.name} · ${c.email}`, badge(c.patch ? `patch ${c.patch}` : 'no patch test', c.patch ? 'good' : '')))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('booking')) guard(() => bookingPage(q.get('booking')))()
else guard(site)()
