import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', month = new Date().toLocaleDateString('en-CA').slice(0, 7)
const cash = (c) => money(c, currency)
const STAGES = ['enquiry', 'proposal', 'confirmed', 'delivered']
const tone = { enquiry: 'warn', proposal: 'warn', confirmed: 'good', delivered: '', cancelled: 'bad' }
const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')

const enquiryFields = (rooms) => [field('Occasion', input('title', { required: true })), h('div', { class: 'row' }, field('Name', input('client', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', required: true, min: later(1) })), field('From', input('start', { type: 'time', value: '18:00', required: true })), field('To', input('finish', { type: 'time', value: '23:00', required: true }))), field('Room', select('roomId', rooms.map((r) => [r.id, `${r.name} · up to ${r.capacity}`]), rooms[0]?.id)), field('Guests', input('guests', { type: 'number', value: 50, min: 1 })), field('Anything else', input('note'))]

async function open(state, id) {
  const e = await api('/events/' + id)
  const boss = state.me.role === 'owner'
  const fixed = !['enquiry', 'proposal'].includes(e.stage) || e.accepted_by
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const post = (what, body) => guard(async () => { await api(`/events/${id}/${what}`, 'POST', body ?? {}); await again() })
  const d = dialog(e.title, h('div', { class: 'stack' }, h('p', {}, `${e.client} · ${e.date} ${e.start}–${e.finish} · ${e.room} · ${e.guests} guests`), h('div', { class: 'row' }, badge(e.stage, tone[e.stage]), e.lapsed && badge('hold lapsed', 'bad'), e.accepted_by && badge('accepted by ' + e.accepted_by, 'good')), !!e.clash && h('p', { class: 'warn' }, `Clashes with ${e.clash}`), e.note && h('p', { class: 'muted' }, e.note),
    table(['Item', 'Qty', 'Price', 'Line', ''], e.items.map((i) => tr([i.name, i.qty, cash(i.price), cash(i.qty * i.price), !fixed && h('button', { class: 'ghost', 'aria-label': 'Remove ' + i.name, onclick: guard(async () => { await api('/items/' + i.id, 'DELETE'); await again() }) }, '×')])), 'Nothing yet.'), h('p', {}, h('b', {}, cash(e.total)), ` · deposit ${cash(e.deposit)} · paid ${cash(e.paid)}`),
    !fixed && form([h('div', { class: 'row' }, field('Item', input('name', { required: true })), field('Qty', input('qty', { type: 'number', value: 1 })), field('Price each', input('price', { type: 'number', step: '0.01', required: true })))], 'Add to proposal', async (v) => { await api(`/events/${id}/items`, 'POST', { name: v.name, qty: Number(v.qty), price: toCents(v.price) }); await again() }),
    boss && h('div', { class: 'row' }, ['enquiry', 'proposal'].includes(e.stage) && !e.accepted_by && h('button', { class: 'primary', onclick: post('propose') }, e.stage === 'proposal' ? 'Send again' : 'Send proposal'), e.accepted_by && e.paid < e.total && h('button', { class: 'primary', onclick: guard(async () => { const v = prompt('Amount received', String((e.paid ? e.total - e.paid : e.deposit) / 100)); if (v) await post('pay', { amount: toCents(v) })() }) }, 'Take payment'), e.stage === 'confirmed' && h('button', { onclick: post('deliver') }, 'Mark delivered'), !['delivered', 'cancelled'].includes(e.stage) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this booking?')) await post('cancel')() }) }, 'Cancel booking')),
    e.stage !== 'enquiry' && h('a', { href: '/?event=' + e.token, target: '_blank' }, 'Client’s page'),
    h('h3', {}, 'Run of show'), h('ul', { class: 'run' }, e.cues.map((c) => h('li', { class: c.done ? 'done' : '' }, h('time', {}, c.time), h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: c.done ? true : null, onchange: guard(async (ev) => { await api('/cues/' + c.id, 'POST', { done: ev.target.checked }); await again() }) }), c.what), h('small', {}, c.who)))),
    form([h('div', { class: 'row' }, field('Time', input('time', { type: 'time', required: true })), field('What happens', input('what', { required: true })), field('Who', input('who', { required: true })))], 'Add cue', async (v) => { await api(`/events/${id}/cues`, 'POST', v); await again() })))
}

const screens = {
  calendar: { label: 'Calendar', async render(state) {
    const [events, rooms] = await Promise.all([api('/events'), api('/rooms')])
    const add = () => { const d = dialog('New enquiry', form(enquiryFields(rooms), 'Add', async (v) => { const r = await api('/events', 'POST', { ...v, guests: Number(v.guests) }); d.close(); await state.show(); await open(state, r.id) })) }
    const [y, m] = month.split('-').map(Number)
    const days = new Date(y, m, 0).getDate(), lead = (new Date(y, m - 1, 1).getDay() + 6) % 7
    const step = (n) => () => { month = new Date(y, m - 1 + n, 15).toLocaleDateString('en-CA').slice(0, 7); state.show() }
    return [head('Calendar', h('button', { onclick: step(-1), 'aria-label': 'Previous month' }, '‹'), h('b', {}, new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), h('button', { onclick: step(1), 'aria-label': 'Next month' }, '›'), h('a', { href: '/?enquire', target: '_blank' }, 'Enquiry page'), h('button', { class: 'primary', onclick: add }, 'New enquiry')),
      h('div', { class: 'month' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => h('small', {}, x)), Array.from({ length: lead }, () => h('div')), Array.from({ length: days }, (_, i) => { const date = `${month}-${String(i + 1).padStart(2, '0')}`; return h('div', { class: 'cell' }, h('span', {}, i + 1), events.filter((e) => e.date === date && e.stage !== 'cancelled').map((e) => h('button', { class: 'ev ' + e.stage, onclick: guard(() => open(state, e.id)) }, e.title))) })),
      h('h2', {}, 'Coming up'), table(['Date', 'Occasion', 'Room', 'Guests', 'Stage', 'Total'], events.filter((e) => e.date >= later(0) && e.stage !== 'cancelled').map((e) => tr([`${e.date} ${e.start}`, e.title, e.room, e.guests, badge(e.clash ? 'clash' : e.stage, e.clash ? 'bad' : tone[e.stage]), cash(e.total)], guard(() => open(state, e.id)))), 'Nothing booked.')]
  } },
  money: { label: 'Money', owner: true, async render(state) {
    const events = await api('/events')
    const sum = (s, k) => events.filter((e) => e.stage === s).reduce((t, e) => t + e[k], 0)
    return [head('Money'), h('div', { class: 'stats' }, STAGES.map((s) => stat(s, cash(sum(s, 'total'))))), table(['Date', 'Occasion', 'Total', 'Paid', 'Owing'], events.filter((e) => e.stage === 'confirmed').map((e) => tr([e.date, e.title, cash(e.total), cash(e.paid), cash(e.total - e.paid)], guard(() => open(state, e.id)))), 'No confirmed bookings.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const rooms = await api('/rooms')
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Venue'), form([field('Name', input('venue', { value: state.data.venue, required: true })), field('Deposit %', input('deposit', { type: 'number', value: state.data.deposit })), field('Days a proposal holds the room', input('hold', { type: 'number', value: state.data.hold })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), h('div', { class: 'card stack' }, h('h2', {}, 'Rooms'), table(['Room', 'Holds', 'Hire'], rooms.map((r) => tr([r.name, r.capacity, cash(r.hire)])), ''), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Holds', input('capacity', { type: 'number', required: true })), field('Hire fee', input('hire', { type: 'number', step: '0.01', required: true })))], 'Add room', async (v) => { await api('/rooms', 'POST', { name: v.name, capacity: Number(v.capacity), hire: toCents(v.hire) }); await state.show() })), await adminCards(state.show))]
  } },
}

async function enquirePage() {
  const p = await api('/public/rooms')
  currency = p.currency
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, p.venue), h('div', { class: 'cards' }, p.rooms.map((r) => h('div', { class: 'card' }, h('h2', {}, r.name), h('p', {}, `up to ${r.capacity} · from ${cash(r.hire)}`)))), h('div', { class: 'card' }, form(enquiryFields(p.rooms), 'Send enquiry', async (v) => { await api('/public/enquire', 'POST', { ...v, guests: Number(v.guests) }); swap(root, h('div', { class: 'page' }, h('h1', {}, 'Thank you'), h('p', {}, 'We will come back to you with a proposal.'))) }))))
}
async function clientPage(token) {
  const e = await api('/public/event/' + token)
  currency = e.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, e.venue), h('h1', {}, e.title), h('p', {}, `${e.date}, ${e.start}–${e.finish} · ${e.room} · ${e.guests} guests`), badge(e.stage, tone[e.stage]), table(['Item', 'Qty', 'Line'], e.items.map((i) => tr([i.name, i.qty, cash(i.qty * i.price)])), ''), h('p', {}, h('b', {}, `Total ${cash(e.total)}`), ` · deposit ${cash(e.deposit)} · paid ${cash(e.paid)}`),
    e.acceptedBy ? h('p', {}, `Accepted by ${e.acceptedBy}. The date is confirmed once the deposit arrives.`) : e.stage === 'proposal' && !e.lapsed ? [h('p', {}, `We are holding the room until ${e.holdUntil}.`), form([field('Type your full name to accept', input('name', { required: true }))], 'Accept proposal', async (v) => { await api('/public/event/' + token, 'POST', { name: v.name, total: e.total }); toast('Accepted'); await clientPage(token) })] : e.lapsed ? h('p', {}, 'The hold has lapsed. Ask us to send it again.') : null))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Eventmill', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.venue, ...s } } })
guard(() => (q.has('event') ? clientPage(q.get('event')) : q.has('enquire') ? enquirePage() : app.show()))()
