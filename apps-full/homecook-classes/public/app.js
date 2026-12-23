import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', filling: 'warn', full: 'bad', booked: 'good', offered: 'warn', waiting: 'warn', missed: 'bad', cancelled: 'bad', 'refund due': 'warn', 'called off': 'bad' }
const pot = () => h('div', { class: 'pot' }, h('i'), h('i'), h('i'), h('span', {}, '🍲'))

async function classesPage() {
  const d = await api('/public/classes')
  const book = (c) => () => { const x = dialog(`${c.title}, ${c.date}`, form([h('div', { class: 'row' }, field('Seats', input('seats', { type: 'number', value: 1, min: 1, max: 4 })), field('Voucher code', input('voucher'))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Allergies or things you do not eat', input('allergies'))], c.left ? 'Book' : 'Join the waiting list', async (v) => { const r = await api('/public/book', 'POST', { ...v, class: c.id, seats: Number(v.seats) }); x.close(); location.search = '?place=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, pot(), h('h1', {}, d.school), h('p', {}, `Cook beside someone who knows. Cancel free up to ${d.freeDays} days before.`), h('div', { class: 'classes' }, d.classes.map((c) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, c.title), badge(c.stage, tone[c.stage])), h('b', {}, `${c.date} at ${c.time} with ${c.cook}`), h('p', {}, c.menu), c.allergens && h('small', {}, `Uses ${c.allergens}`), h('small', {}, `${money(c.price, d.currency)} a seat · ${c.left} left`), h('button', { class: 'primary', onclick: book(c) }, c.left ? 'Book' : 'Wait for a seat'))), !d.classes.length && h('p', {}, 'New dates soon.'))))
}
async function placePage(token, given) {
  const p = given ?? await api('/public/place/' + token)
  const send = async (action) => placePage(token, await api('/public/place/' + token, 'POST', { action }))
  swap(root, h('div', { class: 'page stack' }, pot(), h('div', { class: 'card stack' }, h('p', {}, p.school), h('h1', {}, p.ref), badge(p.state, tone[p.state]), h('b', {}, `${p.title}, ${p.date} at ${p.time}`), h('p', {}, `${p.seats} seat(s) with ${p.cook}: ${p.menu}`), p.allergies && h('small', {}, `We have noted: ${p.allergies}`), h('p', {}, `${money(p.paid, p.currency)} of ${money(p.price, p.currency)} paid`), p.state === 'offered' && h('button', { class: 'primary', onclick: guard(() => send('accept')) }, 'Take the seat'), p.canCancel && h('button', { onclick: guard(async () => { if (confirm(`Cancel? Money back only up to ${p.freeDays} days before.`)) await send('cancel') }) }, 'Cancel'))))
}

const screens = {
  kitchen: { label: 'Classes', async render(state) {
    const d = await api('/kitchen')
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const off = (c) => () => { const x = dialog(`Call off ${c.title}`, form([field('Why? Everyone is told and refunded', input('why', { required: true }))], 'Call off', async (v) => { const r = await post(`/classes/${c.id}/calloff`, v); x.close(); toast(`${r.told} told`) })) }
    return [head('Classes', h('a', { href: '/?classes', target: '_blank' }, 'Public page')), d.refunds.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Refunds to send'), table(['Ref', 'Name', 'Amount', ''], d.refunds.map((r) => tr([r.ref, r.name, money(r.paid, d.currency), h('button', { onclick: guard(() => post(`/places/${r.id}/refunded`)) }, 'Sent')])), '')), d.classes.map((c) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${c.date} ${c.title}`), badge(c.stage, tone[c.stage]), stat(c.cook, `${c.booked} / ${c.seats}`), c.short && badge(`needs ${c.minimum} to run`, 'bad'), c.state === 'open' && h('button', { onclick: off(c) }, 'Call off')), table(['Ref', 'Name', 'Seats', 'Allergies', 'State', 'Paid', ''], c.places.map((p) => tr([p.ref, p.name, p.seats, p.allergies, badge(p.state, tone[p.state]), money(p.paid, d.currency), p.state === 'booked' && p.paid < p.price ? h('button', { onclick: guard(() => post(`/places/${p.id}/paid`)) }, `Take ${money(p.price - p.paid, d.currency)}`) : ''])), 'No bookings yet.')))]
  } },
  gifts: { label: 'Vouchers', async render(state) {
    const d = await api('/kitchen')
    return [head('Vouchers'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('For', input('to_name', { required: true })), field('Value', input('value', { type: 'number', step: '0.01', required: true })))], 'Sell voucher', async (v) => { const r = await api('/vouchers', 'POST', { to_name: v.to_name, value: toCents(v.value) }); await state.show(); dialog('Voucher code', h('h2', {}, r.code)) })), table(['Code', 'For', 'Value', 'Left', 'Expires'], d.vouchers.map((v) => tr([v.code, v.to_name, money(v.value, d.currency), money(v.left_, d.currency), v.expires])), 'No vouchers sold.')]
  } },
  plan: { label: 'Plan', owner: true, async render(state) {
    return [head('Plan a class'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Class', input('title', { required: true })), field('Cook', input('cook', { required: true })), field('Day', input('date', { type: 'date', required: true })), field('Time', input('time', { type: 'time', value: '18:30' }))), h('div', { class: 'row' }, field('Seats', input('seats', { type: 'number', value: 8 })), field('Fewest to run', input('minimum', { type: 'number', value: 3 })), field('Price a seat', input('price', { type: 'number', step: '0.01', required: true }))), field('Menu', input('menu', { required: true })), field('Allergens used', input('allergens'))], 'Add class', async (v) => { await api('/classes', 'POST', { ...v, seats: Number(v.seats), minimum: Number(v.minimum), price: toCents(v.price) }); state.view = 'kitchen'; await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'School'), form([field('Name', input('school', { value: s.school, required: true })), h('div', { class: 'row' }, field('Free cancellation, days', input('freeDays', { type: 'number', value: s.freeDays })), field('Waiting offer lasts, hours', input('offerHours', { type: 'number', value: s.offerHours })), field('Warn if short, days before', input('runBy', { type: 'number', value: s.runBy })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Homecook Classes', screens, load: async () => { const s = await api('/settings'); return { title: s.school, ...s } } })
guard(() => (q.has('classes') ? classesPage() : q.has('place') ? placePage(q.get('place')) : app.show()))()
