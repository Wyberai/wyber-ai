import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', date = null
const cash = (c) => money(c, currency)

// Rooms down the side, hours across: tap a free hour to book it.
function timeline(rooms, bookings, open, close, onFree, onTaken) {
  const hours = Array.from({ length: close - open }, (_, i) => open + i)
  return h('div', { class: 'timeline', style: `--hours:${hours.length}` }, h('span'), hours.map((n) => h('small', {}, String(n))), rooms.flatMap((r) => [h('b', {}, r.name), ...hours.map((n) => { const b = bookings.find((x) => x.room === r.id && n >= x.start && n < x.start + x.hours); return b ? h('button', { class: 'slot taken' + (b.mine === false ? ' other' : ''), title: b.member_name ?? (b.mine ? 'Yours' : 'Busy'), onclick: () => onTaken?.(b) }, n === b.start ? (b.member_name ?? (b.mine ? 'you' : '')) : '') : h('button', { class: 'slot', 'aria-label': `${r.name} at ${n}`, onclick: () => onFree(r, n) }) })]))
}

const screens = {
  rooms: { label: 'Rooms', async render(state) {
    const d = await api('/space' + (date ? '?date=' + date : ''))
    date = d.date; currency = d.currency
    const free = (r, start) => { if (!d.members.length) return toast('Add a member first', 'bad'); const x = dialog(`${r.name} at ${start}:00`, form([field('Member', select('member', d.members.map((m) => [m.id, m.name]), d.members[0].id)), field('Hours', input('hours', { type: 'number', value: 1, min: 1 }))], 'Book', async (v) => { await api('/bookings', 'POST', { room: r.id, date: d.date, start, hours: Number(v.hours), member: v.member }); x.close(); await state.show() })) }
    const taken = guard(async (b) => { if (confirm(`Cancel ${b.member_name}’s booking?`)) { await api(`/bookings/${b.id}/cancel`, 'POST', {}); await state.show() } })
    return [head('Rooms', input('date', { type: 'date', value: d.date, onchange: guard(async (e) => { date = e.target.value; await state.show() }) })), h('div', { class: 'card' }, timeline(d.rooms, d.bookings, d.open, d.close, free, taken)), h('p', {}, `${d.members.filter((m) => m.here).length} checked in today`)]
  } },
  members: { label: 'Members', async render(state) {
    const d = await api('/space')
    currency = d.currency
    const boss = state.me.role === 'owner'
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Members'), table(['Name', 'Plan', 'Room hours this month', 'In', ''], d.members.map((m) => tr([m.name, boss ? select('p-' + m.id, d.plans.map((p) => [p.name, p.name]), m.plan) : m.plan, `${m.used} of ${m.included}`, m.here ? badge('here', 'good') : '', h('div', { class: 'row' }, h('a', { href: '/?me=' + m.token, target: '_blank' }, 'Their page'), boss && h('button', { onclick: guard(() => post(`/members/${m.id}/plan`, { plan: $(`select[name="p-${m.id}"]`).value })) }, 'Save plan'), boss && h('button', { onclick: guard(async () => { if (confirm(`End ${m.name}’s membership?`)) await post(`/members/${m.id}/end`, {}) }) }, 'End'))])), 'No members yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Plan', select('plan', d.plans.map((p) => [p.name, `${p.name} ${cash(p.fee)}, ${p.hours} h`]), d.plans[0].name)))], 'Add member', (v) => post('/members', v)))]
  } },
  billing: { label: 'Billing', owner: true, async render(state) {
    const d = await api('/space')
    currency = d.currency
    const list = await api('/invoices')
    const last = new Date(Date.UTC(Number(d.today.slice(0, 4)), Number(d.today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7)
    return [head('Billing'), h('div', { class: 'card' }, form([field('Month to bill', input('month', { type: 'month', value: last }))], 'Raise statements', async (v) => { const r = await api('/billing', 'POST', v); toast(`${r.raised} raised`); await state.show() })), table(['Month', 'Member', 'Plan', 'Extra rooms', 'Total', ''], list.map((i) => tr([i.month, i.name, cash(i.fee), cash(i.extra), cash(i.total), i.paid ? badge('paid ' + i.paid, 'good') : h('button', { onclick: guard(async () => { await api('/invoices/paid', 'POST', { member: i.member, month: i.month }); await state.show() }) }, 'Paid')])), 'Nothing billed yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const d = await api('/space')
    currency = d.currency
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Space'), form([field('Name', input('space', { value: state.data.space, required: true })), field('Currency code', input('currency', { value: state.data.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a room'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Seats', input('seats', { type: 'number', value: 4 })), field('Per hour', input('rate', { type: 'number', step: '0.01', value: 15 })))], 'Add room', async (v) => { await api('/rooms', 'POST', { name: v.name, seats: Number(v.seats), rate: toCents(v.rate) }); toast('Added') })), await adminCards(state.show))]
  } },
}

async function mePage(token, on, given) {
  const m = given ?? await api('/public/me/' + token + (on ? '?date=' + on : ''))
  currency = m.currency
  const send = async (body) => mePage(token, m.date, await api('/public/me/' + token, 'POST', { date: m.date, ...body }))
  const free = guard(async (r, start) => { const hours = prompt(`Book ${r.name} from ${start}:00 for how many hours?`, '1'); if (hours) await send({ room: r.id, start, hours: Number(hours) }) })
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.space), h('h1', {}, m.name), !m.active && badge('membership ended', 'bad'), h('p', {}, `${m.plan.name} · ${m.used} of ${m.plan.hours} room hours used this month`), m.active && (m.here ? badge('checked in today', 'good') : h('button', { class: 'primary', onclick: guard(() => send({ action: 'checkin' })) }, 'I’m here')), input('date', { type: 'date', value: m.date, min: m.today, onchange: guard(async (e) => mePage(token, e.target.value)) }), h('div', { class: 'card' }, timeline(m.rooms, m.busy, m.open, m.close, free)), table(['Date', 'From', 'Hours', 'Room', ''], m.bookings.map((b) => tr([b.date, b.start + ':00', b.hours, b.room_name, b.date > m.today && h('button', { onclick: guard(() => send({ action: 'cancel', booking: b.id })) }, 'Cancel')])), 'No bookings.'), m.invoices.length > 0 && table(['Month', 'Total', ''], m.invoices.map((i) => tr([i.month, cash(i.total), i.paid ? badge('paid', 'good') : badge('due', 'warn')])), '')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Rentadesk', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.space, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
