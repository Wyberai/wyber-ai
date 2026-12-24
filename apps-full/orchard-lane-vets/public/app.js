import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const plus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const paws = () => h('div', { class: 'paws', 'aria-hidden': 'true' }, Array.from({ length: 6 }, (_, i) => h('span', { style: `--i:${i}` }, h('i'), h('i'), h('i'), h('i'))))
const picker = (species, date) => { const time = h('select', { name: 'time', 'aria-label': 'Time', required: true }); const load = guard(async () => { const r = await api(`/public/times?species=${encodeURIComponent(species())}&date=${date.value}`); time.replaceChildren(...(r.times.length ? r.times.map((t) => h('option', { value: t }, t)) : [h('option', { value: '' }, 'No times that day')])) }); date.addEventListener('change', load); load(); return { time, load } }

async function site() {
  const p = await api('/public/practice')
  const species = select('species', p.species.map((s) => [s, s])), service = select('service', p.services.map((s) => [s.id, s.name]), p.services[0].id)
  const date = input('date', { type: 'date', min: plus(p.today, 1), value: plus(p.today, 2), required: true })
  const pick = picker(() => species.value, date)
  species.addEventListener('change', pick.load)
  const card = (s) => h('button', { class: 'chip', onclick: () => { service.value = s.id; document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, s.name), h('span', {}, `from ${money(s.price, p.currency)}`))
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, p.practice), h('a', { href: '#services' }, 'Services'), h('a', { href: '#how' }, 'Your visit'), h('a', { class: 'cta', href: '#book' }, 'Book')),
    h('section', { class: 'flip-hero' }, h('div', {}, h('h1', {}, 'Gentle medicine for nervous pets'), h('p', {}, 'An independent practice with separate cat and dog waiting rooms and longer appointments as standard.'), h('a', { class: 'cta', href: '#book' }, 'Book an appointment')), paws()),
    h('section', { id: 'services' }, h('h2', {}, 'Services'), h('div', { class: 'marquee' }, h('div', {}, p.services.map(card), p.services.map((s) => { const c = card(s); c.setAttribute('tabindex', '-1'); c.setAttribute('aria-hidden', 'true'); return c })))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Choose a time', 'Quiet waiting room', 'Clear costs before treatment'].map((x) => h('li', {}, x)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book an appointment'), form([h('div', { class: 'row two' }, field('Pet’s name', input('pet', { required: true })), field('Kind', species)), field('What makes them nervous?', input('nervous', { placeholder: 'Other dogs, men in hats, the table' })), field('Service', service), h('div', { class: 'row two' }, field('Day', date), field('Time', pick.time)), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true }))], 'Book appointment', async (v) => { if (!v.time) throw new Error('Choose another day'); const r = await api('/public/owners', 'POST', v); location.href = `/?pets=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Practice sign-in'), h('span', {}, `Emergency: ${p.phone}`))))
}

async function petsPage(token, given) {
  const o = given ?? await api('/public/owner/' + token)
  const post = async (body) => petsPage(token, await api('/public/owner/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, `${o.name}’s pets`), o.pets.map((pet) => {
    const date = input('date', { type: 'date', min: plus(o.today, 1), value: plus(o.today, 2), required: true })
    const pick = picker(() => pet.species, date)
    return h('div', { class: 'card stack' }, h('h2', {}, `${pet.name} · ${pet.species}`), pet.estimates.map((e) => h('div', { class: 'estimate' }, h('strong', {}, `Costs, ${day(e.date)}`), e.lines.map((l) => h('div', { class: 'row between' }, l.what, money(l.amount, o.currency))), h('div', { class: 'row between' }, h('strong', {}, 'Total'), h('strong', {}, money(e.total, o.currency))), e.state === 'sent' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post({ what: 'answer', estimate: e.id, approve: true })) }, 'Approve'), h('button', { onclick: guard(() => post({ what: 'answer', estimate: e.id, approve: false })) }, 'Decline')) : badge(e.state, e.state === 'approved' ? 'good' : 'bad'))),
      pet.appts.map((a) => h('div', { class: 'row between' }, h('span', {}, `${day(a.date)} ${a.time} · ${a.service}${a.due ? ` · next due ${day(a.due)}` : ''}`), h('span', { class: 'row' }, badge(a.state, a.state === 'seen' ? 'good' : ''), a.state === 'booked' && a.date > o.today && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel?')) await post({ what: 'cancel', appt: a.id }) }) }, 'Cancel')))),
      h('details', {}, h('summary', {}, `Book for ${pet.name}`), form([field('Service', select('service', o.services.map((s) => [s.id, s.name]))), field('Day', date), field('Time', pick.time)], 'Book', (v) => post({ what: 'book', pet_id: pet.id, ...v }))))
  }), h('details', { class: 'card' }, h('summary', {}, 'Add another pet'), form([field('Name', input('pet', { required: true })), field('Kind', select('species', o.species.map((s) => [s, s]))), field('What makes them nervous?', input('nervous'))], 'Add pet', (v) => post({ what: 'pet', ...v }))), h('p', { class: 'muted' }, `Emergencies: ring ${o.phone}, do not book online.`)))
}

const admin = () => shell({ root, appName: 'Orchard Lane Vets', screens: {
  day: { label: 'Rooms', async render(state) {
    const d = await api('/desk' + (state.date ? `?date=${state.date}` : ''))
    const date = input('date', { type: 'date', value: d.date, 'aria-label': 'Day' })
    date.addEventListener('change', () => { state.date = date.value; state.show() })
    return [head('Rooms', date), h('div', { class: 'rooms' }, d.rooms.map((r) => h('div', { class: 'card stack' }, h('h2', {}, `${r.species} room`), r.list.map((a) => h('details', { open: state.open === a.id, ontoggle: (e) => { if (e.target.open) state.open = a.id } }, h('summary', {}, `${a.time} · ${a.name} · ${a.service} `, badge(a.state, a.state === 'seen' ? 'good' : '')), a.nervous && h('p', { class: 'error' }, `Nervous: ${a.nervous}`), h('p', { class: 'muted' }, `${a.owner} · ${a.phone}`), a.state === 'booked' && form([field('Clinical note', h('textarea', { name: 'note', rows: 3 })), field('Outcome', select('state', [['seen', 'Seen'], ['missed', 'Did not attend'], ['cancelled', 'Cancelled']]))], 'Save', async (v) => { await api(`/appts/${a.id}`, 'POST', v); await state.show() }))), !r.list.length && h('p', { class: 'muted' }, 'Empty.'))))]
  } },
  pets: { label: 'Patients', async render(state) {
    const d = await api('/desk')
    if (state.pet) {
      const p = await api(`/pets/${state.pet}`)
      return [head(p.name, h('button', { onclick: () => { state.pet = null; state.show() } }, 'All patients')), h('p', { class: 'muted' }, `${p.species} · ${p.owner_name} · ${p.phone}`), p.nervous && h('p', { class: 'error' }, `Nervous: ${p.nervous}`), h('div', { class: 'card' }, h('h2', {}, 'Estimate before treatment'), p.estimates.map((e) => h('div', { class: 'row between' }, `${day(e.date)} · ${money(e.total, d.currency)}`, badge(e.state, e.state === 'approved' ? 'good' : e.state === 'declined' ? 'bad' : 'warn'))), form([field('One line each, price last', h('textarea', { name: 'lines', rows: 4, required: true, placeholder: 'Anaesthetic 80\nDental clean 160' }))], 'Send estimate', async (v) => { await api(`/pets/${state.pet}/estimate`, 'POST', v); await state.show() })), h('div', { class: 'card' }, h('h2', {}, 'History'), p.notes.map((n) => h('p', {}, `${day(n.date)}: ${n.note}`)), !p.notes.length && h('p', { class: 'muted' }, 'No notes yet.'))]
    }
    return [head('Patients'), d.pets.map((p) => h('button', { class: 'card', onclick: () => { state.pet = p.id; state.show() } }, `${p.name} · ${p.species} · ${p.owner}`)), !d.pets.length && h('p', { class: 'muted' }, 'No patients yet.')]
  } },
  due: { label: 'Due soon', async render(state) {
    const d = await api('/desk')
    return [head('Due soon', d.due.length > 0 && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/reminders', 'POST', {}); alert(`${r.sent} reminders queued`) }) }, 'Send reminders')), d.due.map((x) => h('div', { class: 'card row between' }, `${x.pet} · ${x.service} · ${x.owner}`, badge(x.due, x.due < d.today ? 'bad' : 'warn'))), !d.due.length && h('p', { class: 'muted' }, 'Nothing due in the next month.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { const p = await api('/public/practice'); return [head('Admin'), h('details', { class: 'card' }, h('summary', {}, 'Prices and repeat intervals'), p.services.map((s) => form([h('strong', {}, s.name), h('div', { class: 'row' }, field('Price', input('price', { type: 'number', value: s.price / 100 })), field('Repeat every (months)', input('repeats', { type: 'number', value: s.repeats })))], 'Save', async (v) => { await api(`/services/${s.id}`, 'POST', { price: toCents(v.price), repeats: v.repeats }); await state.show() }))), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('pets')) guard(() => petsPage(q.get('pets')))()
else guard(site)()
