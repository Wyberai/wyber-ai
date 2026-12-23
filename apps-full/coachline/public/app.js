import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const tone = { quoted: '', accepted: 'warn', deposit: 'warn', crewed: 'good', completed: '' }

const ticket = (c, extra) => h('article', { class: 'ticket ' + c.stage }, h('div', { class: 'stub' }, h('b', {}, c.date.slice(8)), h('small', {}, new Date(c.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short' }))), h('div', { class: 'body' }, h('div', { class: 'row' }, h('b', {}, `${c.origin} → ${c.destination}`), badge(c.expired ? 'expired' : c.stage, c.expired ? 'bad' : tone[c.stage])), h('span', {}, `${c.customer} · ${clock(c.start)}–${clock(c.finish)} · ${c.passengers} seats · ${c.vehicleReg}${c.driverName ? ' · ' + c.driverName : ''}`), h('small', {}, `${cash(c.price)} · paid ${cash(c.paid)} · owing ${cash(c.balance)}`), extra))

const screens = {
  diary: { label: 'Charters', async render(state) {
    const d = await api('/diary')
    currency = d.currency
    const boss = state.me.role === 'owner'
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const add = () => { if (!d.vehicles.length) return toast('Add a coach in Fleet first', 'bad'); const x = dialog('New quote', form([h('div', { class: 'row' }, field('Customer', input('customer', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('From', input('origin', { required: true })), field('To', input('destination', { required: true }))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today, min: d.today })), field('Depart', input('start', { type: 'time', value: '09:00' })), field('Back', input('finish', { type: 'time', value: '17:00' }))), h('div', { class: 'row' }, field('Passengers', input('passengers', { type: 'number', value: 40 })), field('Total km', input('km', { type: 'number', value: 100 })), field('Coach', select('vehicle', d.vehicles.map((v) => [v.id, `${v.reg} (${v.seats})`]), d.vehicles[0].id))), field('Price (blank = work it out)', input('price', { type: 'number', step: '0.01' })), field('Notes', input('notes'))], 'Send quote', async (v) => { const r = await api('/charters', 'POST', { ...v, passengers: Number(v.passengers), km: Number(v.km), price: v.price ? toCents(v.price) : '' }); x.close(); toast('Quoted ' + cash(r.price)); await state.show() })) }
    const controls = (c) => h('div', { class: 'row' }, c.stage === 'quoted' && h('a', { href: '/?quote=' + c.token, target: '_blank' }, 'Quote page'), boss && c.stage !== 'quoted' && c.balance > 0 && h('button', { onclick: guard(async () => { const amount = prompt('Amount received', ((c.stage === 'accepted' ? c.deposit - c.paid : c.balance) / 100).toFixed(2)); if (amount) await post(`/charters/${c.id}/pay`, { amount: toCents(amount) }) }) }, 'Record payment'), ['deposit', 'crewed'].includes(c.stage) && select('driver-' + c.id, [['', 'Driver…'], ...d.drivers.map((x) => [x.id, x.name])], c.driver ?? ''), ['deposit', 'crewed'].includes(c.stage) && h('button', { onclick: guard((e) => post(`/charters/${c.id}/driver`, { driver: $(`select[name="driver-${c.id}"]`).value })) }, 'Assign'), c.stage === 'crewed' && h('button', { onclick: guard(() => post(`/charters/${c.id}/complete`)) }, 'Completed'), boss && c.stage !== 'completed' && h('button', { onclick: guard(async () => { if (confirm(`Cancel ${c.customer} on ${c.date}?`)) await post(`/charters/${c.id}/cancel`) }) }, 'Cancel'))
    return [head('Charters', h('button', { class: 'primary', onclick: add }, 'New quote')), h('div', { class: 'stack' }, d.charters.map((c) => ticket(c, controls(c))), !d.charters.length && h('p', { class: 'muted' }, 'No charters yet.'))]
  } },
  fleet: { label: 'Fleet', async render(state) {
    const d = await api('/diary')
    currency = d.currency
    const boss = state.me.role === 'owner'
    return [head('Fleet and drivers'), table(['Coach', 'Seats', 'Day rate', 'Per hour'], d.vehicles.map((v) => tr([v.reg, v.seats, cash(v.rate), cash(v.hour)])), 'No coaches yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Registration', input('reg', { required: true })), field('Seats', input('seats', { type: 'number', required: true })), field('Day rate', input('rate', { type: 'number', step: '0.01', required: true })), field('Per hour', input('hour', { type: 'number', step: '0.01', required: true })))], 'Add coach', async (v) => { await api('/vehicles', 'POST', { reg: v.reg, seats: Number(v.seats), rate: toCents(v.rate), hour: toCents(v.hour) }); await state.show() })), table(['Driver', 'Their jobs'], d.drivers.map((x) => tr([x.name, h('a', { href: '/?driver=' + x.token, target: '_blank' }, 'Day sheet')])), 'No drivers yet.'), boss && h('div', { class: 'card' }, form([field('Driver name', input('name', { required: true }))], 'Add driver', async (v) => { await api('/drivers', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: s.company, required: true })), field('Price per km, in cents', input('perKm', { type: 'number', value: s.perKm })), field('Deposit, percent', input('deposit', { type: 'number', value: s.deposit })), field('Driver hours a day, most', input('maxHours', { type: 'number', value: s.maxHours })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function quotePage(token, given) {
  const c = given ?? await api('/public/quote/' + token)
  currency = c.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, c.company), h('h1', {}, `${c.origin} → ${c.destination}`), h('p', {}, `${c.date} · ${c.start}–${c.finish} · ${c.passengers} passengers on a ${c.seats} seat coach`), h('b', { class: 'price' }, cash(c.price)), h('p', {}, `Deposit ${cash(c.deposit)}. Paid ${cash(c.paid)}. Owing ${cash(c.balance)}.`), c.stage === 'quoted' ? (c.expired ? badge('this quote has expired', 'bad') : h('button', { class: 'primary', onclick: guard(async () => quotePage(token, await api('/public/quote/' + token, 'POST', {}))) }, `Accept (valid to ${c.valid})`)) : badge(c.stage === 'accepted' ? 'accepted: deposit due' : 'booked', 'good')))
}
async function driverPage(token) {
  const d = await api('/public/driver/' + token)
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.name), d.jobs.map((j) => h('div', { class: 'card' }, h('b', {}, `${j.date} ${j.start}–${j.finish} · ${j.reg}`), h('p', {}, `${j.origin} → ${j.destination}`), h('small', {}, `${j.customer} · ${j.passengers} passengers ${j.notes}`))), !d.jobs.length && h('p', {}, 'No jobs booked.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Coachline', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (q.has('quote') ? quotePage(q.get('quote')) : q.has('driver') ? driverPage(q.get('driver')) : app.show()))()
