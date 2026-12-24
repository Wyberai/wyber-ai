import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', date = new Date().toLocaleDateString('en-CA'), find = ''
const cash = (c) => money(c, currency)
const icon = (species) => ({ dog: '🐶', cat: '🐱', rabbit: '🐰', bird: '🐦' })[species.toLowerCase()] ?? '🐾'
const times = Array.from({ length: 30 }, (_, i) => `${String(8 + Math.floor(i / 3)).padStart(2, '0')}:${['00', '20', '40'][i % 3]}`)

const chart = (visits) => {
  const w = visits.filter((v) => v.weight).map((v) => v.weight).reverse()
  if (w.length < 2) return null
  const lo = Math.min(...w), hi = Math.max(...w)
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg'), line = document.createElementNS(NS, 'polyline')
  svg.setAttribute('viewBox', '0 0 200 50'); svg.setAttribute('class', 'weights'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `Weight from ${w[0]} to ${w.at(-1)} kg`)
  line.setAttribute('points', w.map((v, i) => `${i / (w.length - 1) * 196 + 2},${46 - (hi === lo ? .5 : (v - lo) / (hi - lo)) * 42}`).join(' '))
  svg.append(line)
  return svg
}

async function record(state, id) {
  const [p, treatments] = await Promise.all([api('/patients/' + id), api('/treatments')])
  const again = async () => { d.close(); await state.show(); await record(state, id) }
  const items = h('div', { class: 'stack' })
  const add = () => items.append(h('div', { class: 'row' }, select('t', treatments.map((t) => [t.id, `${t.name}${t.stock === null ? '' : ` (${t.stock})`}`]), treatments[0]?.id), h('input', { type: 'number', min: 1, value: 1, 'aria-label': 'Quantity' })))
  const d = dialog(`${icon(p.species)} ${p.name}`, h('div', { class: 'stack' }, !!p.alert && h('p', { class: 'alert' }, '⚠ ' + p.alert), !!p.died && badge('died ' + p.died, ''),
    h('p', { class: 'muted' }, `${p.species} ${p.breed} ${p.born ? '· born ' + p.born : ''} · ${p.owner}, ${p.phone}`), h('a', { href: '/?owner=' + p.token, target: '_blank' }, 'Owner’s page'), chart(p.visits),
    p.due.length > 0 && h('div', { class: 'row' }, p.due.map((x) => badge(`${x.name} due ${x.due}`, x.late ? 'bad' : 'warn'))),
    !p.died && h('details', {}, h('summary', {}, 'New visit'), form([field('Weight (kg)', input('weight', { type: 'number', step: '0.1' })), field('Notes', h('textarea', { name: 'notes', rows: 4, required: true })), items, h('button', { type: 'button', onclick: add }, 'Add treatment or item')], 'Save visit', async (v) => { const r = await api(`/patients/${id}/visits`, 'POST', { weight: v.weight, notes: v.notes, items: [...items.children].map((x) => ({ treatmentId: x.querySelector('select').value, qty: Number(x.querySelector('input').value) })) }); toast('Saved · ' + cash(r.total)); await again() })),
    h('h3', {}, 'History'), p.visits.map((v) => h('article', { class: 'card stack' }, h('div', { class: 'row between' }, h('b', {}, v.date + (v.weight ? ` · ${v.weight} kg` : '')), h('small', { class: 'muted' }, v.vet)), h('p', {}, v.notes), v.given.map((g) => h('small', {}, `${g.qty} × ${g.name} · ${cash(g.qty * g.price)}`)),
      h('div', { class: 'row' }, h('span', {}, `Total ${cash(v.total)}`), v.paid >= v.total ? badge('paid', 'good') : h('button', { onclick: guard(async () => { await api(`/visits/${v.id}/pay`, 'POST', { amount: v.total - v.paid }); await again() }) }, `Take ${cash(v.total - v.paid)}`)))),
    h('button', { class: 'ghost', onclick: guard(async () => { const alert = prompt('Warning shown on this record', p.alert); if (alert === null) return; await api('/patients/' + id, 'PATCH', { alert, died: p.died }); await again() }) }, 'Edit warning')))
}

const screens = {
  diary: { label: 'Today', async render(state) {
    const [slots, pets] = await Promise.all([api('/slots?date=' + date), api('/patients')])
    const book = (time) => { const d = dialog('Book ' + time, form([field('Patient', select('petId', pets.filter((p) => !p.died).map((p) => [p.id, `${p.name} (${p.owner})`]), pets[0]?.id)), field('Reason', input('reason', { required: true }))], 'Book', async (v) => { await api('/slots', 'POST', { ...v, date, time }); d.close(); await state.show() })) }
    return [head('Diary', h('input', { type: 'date', value: date, style: 'width:auto', 'aria-label': 'Day', onchange: (e) => { date = e.target.value; state.show() } })),
      h('ol', { class: 'diary' }, times.map((t) => { const s = slots.find((x) => x.time === t); return h('li', { class: s ? s.state : 'free' }, h('time', {}, t), s ? [h('button', { class: 'booking', onclick: guard(() => record(state, s.petId)) }, h('b', {}, s.pet), ` ${s.owner} · ${s.reason}`, s.alert && ' ⚠'), s.state === 'booked' ? h('button', { class: 'ghost', 'aria-label': 'Cancel', onclick: guard(async () => { await api('/slots/' + s.id, 'DELETE'); await state.show() }) }, '×') : badge('seen', 'good')] : pets.length > 0 && h('button', { class: 'ghost', onclick: () => book(t) }, 'free')) }))]
  } },
  patients: { label: 'Patients', async render(state) {
    const all = await api('/patients')
    const add = () => { const d = dialog('New patient', form([field('Pet name', input('name', { required: true })), h('div', { class: 'row' }, field('Species', input('species', { required: true, value: 'Dog' })), field('Breed', input('breed'))), field('Born', input('born', { type: 'date' })), field('Warnings', input('alert')), field('Owner', input('owner', { required: true })), field('Phone', input('phone', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Register', async (v) => { await api('/patients', 'POST', v); d.close(); await state.show() })) }
    const grid = h('div', { class: 'pets' })
    const draw = () => grid.replaceChildren(...all.filter((p) => `${p.name} ${p.owner} ${p.phone}`.toLowerCase().includes(find.toLowerCase())).map((p) => h('button', { class: 'pet' + (p.died ? ' gone' : ''), onclick: guard(() => record(state, p.id)) }, h('span', { class: 'face' }, icon(p.species)), h('b', {}, p.name), h('small', { class: 'muted' }, p.owner), !!p.alert && badge('⚠ ' + p.alert, 'bad'), p.owes > 0 && badge('owes ' + cash(p.owes), 'warn'))))
    draw()
    return [head('Patients', h('input', { type: 'search', placeholder: 'Pet, owner or phone', value: find, 'aria-label': 'Search', oninput: (e) => { find = e.target.value; draw() } }), h('button', { class: 'primary', onclick: add }, 'New patient')), grid]
  } },
  recalls: { label: 'Recalls', async render(state) {
    const rows = await api('/recalls')
    return [head('Due in the next 30 days', state.me.role === 'owner' && rows.length > 0 && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/recalls/send', 'POST', {}); toast(`${r.count} reminders queued`) }) }, 'Send reminders')), table(['Due', 'Pet', 'What', 'Owner', 'Phone'], rows.map((r) => tr([badge(r.due, r.late ? 'bad' : 'warn'), r.pet, r.name, r.owner, r.phone], () => record(state, r.petId))), 'Nothing due.')]
  } },
  price: { label: 'Treatments', async render(state) {
    const rows = await api('/treatments')
    return [head('Treatments and stock'), table(['Name', 'Price', 'Stock', 'Repeats', 'Dose limit'], rows.map((t) => tr([t.name, cash(t.price), t.stock ?? '—', t.repeat_days ? `every ${t.repeat_days} days` : '—', t.per_kg ? `${t.per_kg} per kg` : '—'])), ''), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Stock', input('stock', { type: 'number' })), field('Repeat days', input('repeatDays', { type: 'number' })), field('Max per kg', input('perKg', { type: 'number', step: 'any' })))], 'Add', async (v) => { await api('/treatments', 'POST', { ...v, price: toCents(v.price) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Clinic'), form([field('Name', input('clinic', { value: state.data.clinic, required: true })), field('Phone', input('phone', { value: state.data.phone })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function ownerPage(token) {
  const o = await api('/public/owner/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, `${o.clinic} · ${o.phone}`), h('h1', {}, 'Hello, ' + o.name), o.pets.map((p) => h('section', { class: 'card stack' }, h('h2', {}, `${icon(p.species)} ${p.name}`), p.due.map((d) => badge(`${d.name} due ${d.due}`, d.late ? 'bad' : 'warn')), p.appointments.map((a) => h('p', {}, `Booked: ${a.date} at ${a.time}, ${a.reason}`)), h('small', { class: 'muted' }, p.visits.length ? 'Visits: ' + p.visits.join(', ') : 'No visits yet')))))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Pawsheet', nav: 'side', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.clinic, ...s } } })
guard(() => (q.has('owner') ? ownerPage(q.get('owner')) : show()))()
