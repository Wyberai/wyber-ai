import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', date = null
const cash = (c) => money(c, currency)
const next = { scheduled: 'boarding', boarding: 'under way', 'under way': 'docked' }

const gauge = (used, of, label) => h('div', { class: 'gauge' }, h('div', { class: 'water' }, h('i', { style: `height:${of ? used / of * 100 : 0}%` })), h('small', {}, `${used}/${of} ${label}`))

const screens = {
  sailings: { label: 'Sailings', async render(state) {
    const d = await api('/sailings' + (date ? '?date=' + date : ''))
    date = d.date; currency = d.currency
    const boss = state.me.role === 'owner'
    const manifest = guard(async (s) => { const m = await api(`/sailings/${s.id}/manifest`); dialog(`Manifest ${s.date} ${s.time}`, h('div', {}, h('p', {}, `${m.pax} booked, ${m.aboard} aboard, ${m.cars} vehicles`), table(['Ref', 'Passengers', 'Vehicles', 'State'], m.bookings.map((b) => tr([b.ref, b.names.join(', '), b.cars.join(', '), b.state])), 'Nobody booked.'), h('button', { onclick: () => window.print() }, 'Print'))) })
    const add = () => { const x = dialog('Add sailings', form([h('div', { class: 'row' }, field('From', input('origin', { required: true })), field('To', input('destination', { required: true }))), h('div', { class: 'row' }, field('First date', input('date', { type: 'date', value: d.date, min: d.today })), field('Time', input('time', { type: 'time', value: '09:00' })), field('Daily for', input('days', { type: 'number', value: 7 }))), h('div', { class: 'row' }, field('Passenger limit', input('seats', { type: 'number', value: 100 })), field('Vehicle spaces', input('lane', { type: 'number', value: 12 }))), h('div', { class: 'row' }, field('Adult fare', input('adult', { type: 'number', step: '0.01', value: 8 })), field('Child fare', input('child', { type: 'number', step: '0.01', value: 4 })), field('Vehicle fare', input('car', { type: 'number', step: '0.01', value: 20 })))], 'Add', async (v) => { await api('/sailings', 'POST', { ...v, days: Number(v.days), seats: Number(v.seats), lane: Number(v.lane), adult: toCents(v.adult), child: toCents(v.child), car: toCents(v.car) }); x.close(); date = v.date; await state.show() })) }
    return [head('Sailings', input('date', { type: 'date', value: d.date, onchange: guard(async (e) => { date = e.target.value; await state.show() }) }), h('a', { href: '/?book', target: '_blank' }, 'Booking page'), boss && h('button', { class: 'primary', onclick: add }, 'Add sailings')),
      h('form', { class: 'card row', onsubmit: guard(async (e) => { e.preventDefault(); const r = await api('/checkin', 'POST', { ref: new FormData(e.target).get('ref') }); toast(`${r.ref}: ${r.names.length} aboard, ${cash(r.total)}`); await state.show() }) }, field('Check in by reference', input('ref', { required: true, autocomplete: 'off' })), h('button', { class: 'primary' }, 'Check in')),
      h('div', { class: 'stack' }, d.sailings.map((s) => h('article', { class: 'sailing ' + (s.cancelled ? 'cancelled' : s.stage.replace(' ', '-')) }, h('time', {}, s.time), h('div', { class: 'stack' }, h('b', {}, `${s.origin} → ${s.destination}`), badge(s.cancelled ? 'cancelled: ' + s.cancelled : s.stage, s.cancelled ? 'bad' : s.stage === 'boarding' ? 'warn' : ''), h('div', { class: 'row' }, h('button', { onclick: () => manifest(s) }, 'Manifest'), !s.cancelled && next[s.stage] && h('button', { class: 'primary', onclick: guard(async () => { await api(`/sailings/${s.id}/stage`, 'POST', { stage: next[s.stage] }); await state.show() }) }, '→ ' + next[s.stage]), boss && !s.cancelled && ['scheduled', 'boarding'].includes(s.stage) && h('button', { onclick: guard(async () => { const reason = prompt('Why is it cancelled?'); if (reason) { await api(`/sailings/${s.id}/cancel`, 'POST', { reason }); await state.show() } }) }, 'Cancel'))), gauge(s.pax, s.seats, 'people'), gauge(s.cars, s.lane, 'cars'))), !d.sailings.length && h('p', { class: 'muted' }, 'No sailings that day.'))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Operator'), form([field('Name', input('operator', { value: state.data.operator, required: true })), field('Currency code', input('currency', { value: state.data.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function bookPage(on) {
  const d = await api('/public/sailings' + (on ? '?date=' + on : ''))
  currency = d.currency
  const choose = (s) => () => { const x = dialog(`${s.time} ${s.origin} → ${s.destination}`, form([field('Passenger names, one per line, adults first', h('textarea', { name: 'names', rows: 4, required: true })), field('How many are children', input('children', { type: 'number', value: 0, min: 0 })), field('Vehicle registrations, one per line', h('textarea', { name: 'cars', rows: 2 })), field('Email', input('email', { type: 'email', required: true })), h('small', {}, `Adult ${cash(s.adult)} · child ${cash(s.child)} · vehicle ${cash(s.car)}. Pay at the slipway.`)], 'Book', async (v) => { const r = await api('/public/book', 'POST', { sailing: s.id, names: v.names.split('\n'), children: Number(v.children), cars: v.cars.split('\n').filter((c) => c.trim()), email: v.email }); x.close(); location.search = '?booking=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.operator), input('date', { type: 'date', value: d.date, min: d.today, onchange: guard(async (e) => bookPage(e.target.value)) }), d.sailings.map((s) => h('div', { class: 'card row' }, h('b', {}, s.time), h('span', {}, `${s.origin} → ${s.destination}`), s.cancelled ? badge('cancelled', 'bad') : s.closed ? badge('closed') : s.freeSeats < 1 ? badge('full', 'warn') : [h('small', {}, `${s.freeSeats} seats, ${s.freeCars} car spaces`), h('button', { class: 'primary', onclick: choose(s) }, 'Book')])), !d.sailings.length && h('p', {}, 'No sailings that day.')))
}
async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  currency = b.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, b.operator), h('div', { class: 'ref' }, b.ref), h('h1', {}, `${b.origin} → ${b.destination}`), h('p', {}, `${b.date} at ${b.time}`), h('p', {}, b.names.join(', ')), b.cars.length > 0 && h('p', {}, b.cars.join(', ')), h('b', {}, `${cash(b.total)} to pay`), b.cancelled ? badge('sailing cancelled: ' + b.cancelled, 'bad') : badge(b.state, b.state === 'cancelled' ? 'bad' : 'good'), b.state === 'booked' && !b.cancelled && h('button', { onclick: guard(async () => { if (confirm('Cancel this booking?')) await bookingPage(token, await api(`/public/booking/${token}/cancel`, 'POST', {})) }) }, 'Cancel booking')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Ferrybook', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.operator, ...s } } })
guard(() => (q.has('book') ? bookPage() : q.has('booking') ? bookingPage(q.get('booking')) : app.show()))()
