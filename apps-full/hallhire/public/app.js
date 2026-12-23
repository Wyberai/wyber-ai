import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { pencilled: 'warn', confirmed: 'good', finished: 'good', cancelled: 'bad', lapsed: 'bad' }
const bunting = () => h('div', { class: 'bunting' }, Array.from({ length: 14 }, (_, i) => h('i', { style: `--i:${i}` })))
const hours = (opens, closes, busy) => h('div', { class: 'hours' }, Array.from({ length: closes - opens }, (_, i) => { const t = opens + i; const b = busy.find((s) => t >= s.start && t < s.finish); return h('span', { class: b ? b.state : 'free', title: b ? [b.ref, b.name, b.purpose, b.state].filter(Boolean).join(' · ') : 'free' }, String(t)) }))

async function roomsPage(date) {
  const d = await api('/public/rooms' + (date ? '?date=' + date : ''))
  const when = input('date', { type: 'date', value: d.date, min: d.date < d.today ? d.date : d.today })
  when.addEventListener('change', guard(() => roomsPage(when.value)))
  const open = d.rooms.filter((r) => !r.closed)
  const which = select('room', open.map((r) => [r.id, r.name]), open[0]?.id)
  swap(root, h('div', { class: 'page stack' }, bunting(), h('h1', {}, d.hall), h('p', {}, 'Community rooms by the hour.'), h('div', { class: 'card' }, field('Which day?', when)), d.rooms.map((r) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, r.name), badge(`${r.seats} people`), r.closed ? badge('closed', 'bad') : null), h('small', {}, r.about), h('b', {}, `${money(r.hourly, d.currency)} an hour${r.deposit ? `, ${money(r.deposit, d.currency)} deposit` : ''}`), hours(d.opens, d.closes, r.taken))), h('div', { class: 'card stack' }, h('h2', {}, 'Pencil it in'), h('small', {}, `We hold it ${d.holdDays} days while we confirm.`), form([h('div', { class: 'row' }, field('Room', which), field('From (hour)', input('start', { type: 'number', value: 18, min: d.opens, max: d.closes - 1 })), field('Hours', input('hours', { type: 'number', value: 2, min: 1 })), field('Weeks in a row', input('weeks', { type: 'number', value: 1, min: 1, max: 26 }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('People', input('people', { type: 'number', value: 20, required: true }))), field('What is it for?', input('purpose', { required: true }))], 'Request', async (v) => { const r = await api('/public/request', 'POST', { ...v, room: which.value, date: when.value, start: Number(v.start), hours: Number(v.hours), weeks: Number(v.weeks), people: Number(v.people) }); location.search = '?booking=' + r.token }))))
}
async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  swap(root, h('div', { class: 'page stack' }, bunting(), h('div', { class: 'card stack' }, h('p', {}, b.hall), h('h1', {}, b.ref), h('b', {}, `${b.room}: ${b.purpose}`), badge(b.state === 'pencilled' ? `pencilled until ${b.expires}` : b.state, tone[b.state]), table(['Date', 'From', 'To'], b.dates.map((s) => tr([s.date, `${s.start}:00`, `${s.finish}:00`])), ''), h('p', {}, `Fee ${money(b.fee, b.currency)}, deposit ${money(b.deposit, b.currency)}${b.paid ? ', paid' : ''}`), b.returned !== null && h('p', {}, `Deposit returned: ${money(b.returned, b.currency)}${b.why ? ` (${b.why})` : ''}`), b.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel this booking?')) await bookingPage(token, await api(`/public/booking/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/desk' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const cancel = (r) => () => { const x = dialog(`Cancel ${r.ref}`, form([field('Why? They are told', input('why', { required: true }))], 'Cancel booking', async (v) => { await post(`/requests/${r.id}/cancel`, v); x.close() })) }
    const settle = (r) => () => { const x = dialog(`Close ${r.ref}`, form([field(`Deposit returned (of ${money(r.deposit, d.currency)})`, input('returned', { type: 'number', step: '0.01', value: (r.deposit / 100).toFixed(2) })), field('If keeping any, why', input('why'))], 'Close', async (v) => { await post(`/requests/${r.id}/close`, { returned: toCents(v.returned), why: v.why }); x.close() })) }
    return [head('Diary', when, h('a', { href: '/?rooms', target: '_blank' }, 'Public page')), d.rooms.map((r) => h('section', { class: 'card stack' }, h('h2', {}, r.name), hours(d.opens, d.closes, d.grid.filter((s) => s.room === r.id)))), h('h2', {}, 'Bookings'), table(['Ref', 'Room', 'Who', 'When', 'Money', 'State', ''], d.requests.map((r) => tr([r.ref, r.room_name, `${r.name}${r.member ? ' (member)' : ''}: ${r.purpose}, ${r.people}`, `${r.dates[0].date} ${r.dates[0].start}:00${r.dates.length > 1 ? ` × ${r.dates.length} weeks` : ''}`, `${money(r.fee, d.currency)} + ${money(r.deposit, d.currency)}`, badge(r.state === 'pencilled' ? `pencilled to ${r.expires}` : r.paid ? 'paid' : r.state, tone[r.state]), h('div', { class: 'row' }, r.state === 'pencilled' && h('button', { class: 'primary', onclick: guard(() => post(`/requests/${r.id}/confirm`)) }, 'Confirm'), r.state === 'confirmed' && !r.paid && h('button', { class: 'primary', onclick: guard(() => post(`/requests/${r.id}/paid`)) }, 'Paid'), r.paid && h('button', { onclick: settle(r) }, 'Close'), h('button', { onclick: cancel(r) }, 'Cancel'))])), 'No bookings.')]
  } },
  rooms: { label: 'Rooms', async render(state) {
    const d = await api('/desk')
    const post = async (path, body) => { await api(path, 'POST', body); toast('Saved'); await state.show() }
    return [head('Rooms'), table(['Room', 'Seats', 'An hour', 'Deposit', ''], d.rooms.map((r) => tr([r.name, r.seats, money(r.hourly, d.currency), money(r.deposit, d.currency), r.closed ? badge('closed', 'bad') : ''])), ''), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Room', input('name', { required: true })), field('Seats', input('seats', { type: 'number', required: true })), field('An hour', input('hourly', { type: 'number', step: '0.01', required: true })), field('Deposit', input('deposit', { type: 'number', step: '0.01', value: 0 })), h('label', { class: 'row' }, input('closed', { type: 'checkbox' }), 'Closed')), field('About', input('about', { required: true }))], 'Add or update room', (v) => post('/rooms', { ...v, seats: Number(v.seats), hourly: toCents(v.hourly), deposit: toCents(v.deposit), closed: !!v.closed }))), h('h2', {}, 'Members'), table(['Name', 'Email', ''], d.members.map((m) => tr([m.name, m.email, h('button', { onclick: guard(() => post('/members', { email: m.email, remove: true })) }, 'Remove')])), 'No members.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add member', (v) => post('/members', v)))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Hall'), form([field('Name', input('hall', { value: s.hall, required: true })), h('div', { class: 'row' }, field('Opens (hour)', input('opens', { type: 'number', value: s.opens })), field('Closes (hour)', input('closes', { type: 'number', value: s.closes })), field('Days a pencil is held', input('holdDays', { type: 'number', value: s.holdDays })), field('Member discount %', input('memberOff', { type: 'number', value: s.memberOff })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Hallhire', screens, load: async () => { const s = await api('/settings'); return { title: s.hall, ...s } } })
guard(() => (q.has('rooms') ? roomsPage(q.get('rooms')) : q.has('booking') ? bookingPage(q.get('booking')) : app.show()))()
