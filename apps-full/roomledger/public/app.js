import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const tone = { inspected: 'good', clean: 'warn', cleaning: 'warn', dirty: 'bad', occupied: '', 'due out': 'warn', 'out of order': 'bad' }

function reserve(state, rooms, preset) {
  const d = dialog('New booking', form([field('Guest', input('guest', { required: true })), field('Room', select('room', rooms.map((r) => [r.number, `${r.number} · ${r.type} · ${cash(r.rate)}`]), preset)), h('div', { class: 'row' }, field('Arrive', input('arrive', { type: 'date', value: day(0), required: true })), field('Depart', input('depart', { type: 'date', value: day(1), required: true }))), field('Note', input('note'))], 'Book', async (v) => { await api('/stays', 'POST', v); d.close(); toast('Booked'); await state.show() }))
}
const action = (state, sid, name, done) => guard(async () => { const b = await api(`/stays/${sid}/act`, 'POST', { action: name }); done?.(); await state.show(); if (name === 'checkout') dialog('Folio', h('div', { class: 'stack' }, table(['Item', 'Amount'], [tr([`${b.nights} night(s)`, cash(b.room)]), ...b.extras.map((e) => tr([e.what, cash(e.amount)]))], ''), h('h2', {}, 'Total ' + cash(b.total)), h('button', { onclick: () => print() }, 'Print'))) })

function open(state, rooms, r) {
  const boss = state.me.role === 'owner'
  const step = { dirty: ['cleaning', 'Start cleaning'], cleaning: ['clean', 'Cleaned'], clean: ['inspected', 'Inspected'] }[r.clean]
  const d = dialog(`Room ${r.number} · ${r.type}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(r.status, tone[r.status]), !!r.cleaner && h('span', { class: 'muted' }, 'cleaner: ' + r.cleaner)), !!r.out_of_order && h('p', {}, r.out_of_order),
    !!r.stay && h('div', { class: 'card stack' }, h('b', {}, `${r.stay.guest} until ${r.stay.depart}`), form([h('div', { class: 'row' }, field('Extra', input('what', { required: true })), field('Amount', input('amount', { type: 'number', step: '0.01', required: true })))], 'Add to bill', async (v) => { await api(`/stays/${r.stay.id}/extras`, 'POST', { what: v.what, amount: toCents(v.amount) }); d.close(); toast('Added') }), h('button', { class: 'primary', onclick: action(state, r.stay.id, 'checkout', () => d.close()) }, 'Check out')),
    r.arrival && !r.stay && h('div', { class: 'row' }, h('span', {}, `Arriving: ${r.arrival.guest}`), h('button', { class: 'primary', onclick: action(state, r.arrival.id, 'checkin', () => d.close()) }, 'Check in'), h('button', { class: 'ghost', onclick: action(state, r.arrival.id, 'cancel', () => d.close()) }, 'Cancel booking')),
    step && (step[0] !== 'inspected' || boss) && h('button', { onclick: guard(async () => { await api(`/rooms/${r.number}/house`, 'POST', { to: step[0] }); d.close(); await state.show() }) }, step[1]),
    !r.stay && r.clean !== 'dirty' && h('button', { class: 'ghost', onclick: guard(async () => { await api(`/rooms/${r.number}/house`, 'POST', { to: 'dirty' }); d.close(); await state.show() }) }, 'Needs cleaning again'),
    !r.out_of_order && !r.stay && h('button', { onclick: () => { d.close(); reserve(state, rooms, r.number) } }, 'Book this room'),
    form([field('Out of order because (leave empty to return to service)', input('fault', { value: r.out_of_order }))], 'Save', async (v) => { await api(`/rooms/${r.number}/fault`, 'POST', v); d.close(); await state.show() })))
}

const screens = {
  board: { label: 'Room rack', async render(state) {
    const rooms = await api('/board')
    const floors = [...new Set(rooms.map((r) => r.floor))]
    const n = (s) => rooms.filter((r) => r.status === s).length
    return [head('Room rack', h('button', { class: 'primary', onclick: () => reserve(state, rooms) }, 'New booking')), h('div', { class: 'row' }, ['inspected', 'clean', 'cleaning', 'dirty', 'occupied', 'due out'].map((s) => badge(`${n(s)} ${s}`, tone[s]))),
      floors.map((f) => h('section', { class: 'floor' }, h('h3', {}, 'Floor ' + f), h('div', { class: 'rack' }, rooms.filter((r) => r.floor === f).map((r) => h('button', { class: 'key ' + r.status.replace(/ /g, '-') + (r.priority ? ' first' : ''), onclick: () => open(state, rooms, r) }, h('b', {}, r.number), h('small', {}, r.stay?.guest ?? r.arrival?.guest ?? r.type), h('em', {}, r.priority ? 'clean first' : r.status))))))]
  } },
  stays: { label: 'Bookings', async render(state) {
    const rows = await api('/stays')
    return [head('Bookings'), table(['Guest', 'Room', 'Arrive', 'Depart', 'Total', 'State', ''], rows.map((s) => tr([s.guest, s.room, s.arrive, s.depart, cash(s.total), badge(s.state, s.state === 'in' ? 'good' : ''), s.state === 'booked' && s.arrive <= day(0) && h('button', { onclick: action(state, s.id, 'checkin') }, 'Check in')])), 'No bookings.')]
  } },
  figures: { label: 'Occupancy', owner: true, async render() {
    const rows = await api('/figures')
    return [head('Next 14 nights'), h('div', { class: 'stats' }, stat('Tonight', rows[0].occupancy + '%'), stat('Room revenue, 14 nights', cash(rows.reduce((n, r) => n + r.revenue, 0)))), h('div', { class: 'graph' }, rows.map((r) => h('div', { title: `${r.date}: ${r.sold} rooms, ${cash(r.revenue)}` }, h('i', { style: `height:${r.occupancy}%` }), h('small', {}, r.date.slice(8))))), table(['Night', 'Rooms sold', 'Occupancy', 'Revenue'], rows.map((r) => tr([r.date, r.sold, r.occupancy + '%', cash(r.revenue)])), '')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Hotel'), form([field('Name', input('hotel', { value: state.data.hotel, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a room'), form([h('div', { class: 'row' }, field('Number', input('number', { required: true })), field('Type', input('type', { required: true })), field('Floor', input('floor', { type: 'number', value: 1 })), field('Rate', input('rate', { type: 'number', step: '0.01', required: true })))], 'Add', async (v) => { await api('/rooms', 'POST', { ...v, floor: Number(v.floor), rate: toCents(v.rate) }); toast('Room added') })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Roomledger', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.hotel, ...s } } })
guard(app.show)()
