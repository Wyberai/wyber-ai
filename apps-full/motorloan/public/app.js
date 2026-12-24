import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { parked: 'good', booked: 'warn', charging: 'warn', 'off the road': 'bad', out: 'warn', done: 'good', cancelled: '' }
const nice = (t) => t.replace('T', ' ')
const plate = (reg) => h('span', { class: 'plate' }, reg)
const road = () => h('div', { class: 'road' }, h('span', { class: 'car' }, '🚗'))
const readings = (label, extra, send) => form([h('div', { class: 'row' }, field('Odometer', input('miles', { type: 'number', required: true })), field('Fuel or charge, %', input('level', { type: 'number', min: 0, max: 100, required: true }))), field(extra, input('damage'))], label, (v) => send({ miles: Number(v.miles), level: Number(v.level), damage: v.damage }))

async function carsPage() {
  const d = await api('/public/cars')
  swap(root, h('div', { class: 'page stack' }, road(), h('h1', {}, d.club), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Licence number', input('licence', { required: true })), field('Valid until', input('licence_until', { type: 'date', required: true })))], 'Apply to drive', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token })), h('div', { class: 'garage' }, d.cars.map((c, i) => h('article', { class: 'card stack', style: `--i:${i}` }, plate(c.reg), h('h2', {}, c.name), h('small', {}, `${c.power} · ${c.bay}`), h('b', {}, `${money(c.hour, d.currency)} an hour + ${money(c.per_mile, d.currency)} a mile`), badge(c.stage, tone[c.stage]))))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const book = (c) => () => { const x = dialog(c.name, form([h('div', { class: 'row' }, field('From', input('starts', { type: 'datetime-local', step: 3600, min: d.now, required: true })), field('Hours', input('hours', { type: 'number', value: 2, min: 1 })))], 'Book', async (v) => { await send({ action: 'book', car: c.id, starts: v.starts.slice(0, 13) + ':00', hours: Number(v.hours) }); x.close() })) }
  const act = (t, action, label, extra) => () => { const x = dialog(`${label}, ${t.reg}`, readings(label, extra, async (v) => { await send({ action, trip: t.id, ...v }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.club), h('h1', {}, d.name), d.state !== 'approved' && badge(d.state === 'waiting' ? 'we are checking your licence' : d.state, 'warn'), d.trips.map((t) => h('div', { class: 'card stack' }, h('div', { class: 'row' }, plate(t.reg), h('b', {}, `${nice(t.starts)} to ${nice(t.ends)}`), badge(t.overdue ? 'overdue' : t.state, t.overdue ? 'bad' : tone[t.state])), h('small', {}, `${t.car_name}, ${t.bay}`), t.total !== null && h('b', {}, `${money(t.total, d.currency)} (time ${money(t.time_fee, d.currency)}, miles ${money(t.mile_fee, d.currency)}${t.late_fee ? `, late ${money(t.late_fee, d.currency)}` : ''}${t.fuel_fee ? `, refuel ${money(t.fuel_fee, d.currency)}` : ''}) ${t.paid ? 'paid' : 'due'}`), t.state === 'booked' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: act(t, 'pickup', 'Pick up', 'Damage you can see') }, 'Pick up'), h('button', { onclick: guard(() => send({ action: 'cancel', trip: t.id })) }, 'Cancel')), t.state === 'out' && h('button', { class: 'primary', onclick: act(t, 'return', 'Return', 'Any new damage?') }, 'Return'))), h('div', { class: 'garage' }, d.cars.map((c, i) => h('article', { class: 'card stack', style: `--i:${i}` }, plate(c.reg), h('h2', {}, c.name), c.next.map((t) => h('small', {}, `taken ${nice(t.starts)} to ${nice(t.ends)}`)), d.state === 'approved' && c.stage !== 'off the road' && h('button', { class: 'primary', onclick: book(c) }, 'Book'))))))
}

const screens = {
  fleet: { label: 'Fleet', async render(state) {
    const d = await api('/fleet')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    return [head('Fleet', h('a', { href: '/?cars', target: '_blank' }, 'Public page')), h('div', { class: 'garage' }, d.cars.map((c, i) => h('article', { class: 'card stack', style: `--i:${i}` }, plate(c.reg), h('b', {}, c.name), h('small', {}, `${c.bay} · ${c.odometer} mi`), badge(c.stage, tone[c.stage]), h('button', { onclick: guard(() => post(`/cars/${c.id}/state`, { state: c.state === 'parked' ? 'off the road' : 'parked' })) }, c.state === 'parked' ? 'Take off road' : 'Back in service')))), h('h2', {}, 'Trips'), table(['From', 'To', 'Car', 'Driver', 'State', 'Total', ''], d.trips.map((t) => tr([nice(t.starts), nice(t.ends), t.reg, t.member_name, badge(t.overdue ? 'overdue' : t.state, t.overdue ? 'bad' : tone[t.state]), t.total === null ? '' : money(t.total, d.currency), t.state === 'done' && !t.paid ? h('button', { onclick: guard(() => post(`/trips/${t.id}/paid`)) }, 'Paid') : ''])), 'No trips yet.'), h('h2', {}, 'Damage'), table(['Car', 'What', 'By', 'Day', ''], d.damage.map((x) => tr([x.reg, x.what, x.member ?? '', x.reported, x.fixed ? badge('repaired', 'good') : h('button', { onclick: guard(() => post(`/damage/${x.id}/fixed`)) }, 'Repaired')])), 'None reported.')]
  } },
  drivers: { label: 'Drivers', async render(state) {
    const d = await api('/fleet')
    const boss = state.me.role === 'owner'
    return [head('Drivers'), table(['Name', 'Email', 'Licence', 'Until', 'State', ''], d.members.map((m) => tr([m.name, m.email, m.licence, m.licence_until, badge(m.state, m.state === 'approved' ? 'good' : 'warn'), boss ? h('button', { class: m.state === 'approved' ? '' : 'primary', onclick: guard(async () => { await api(`/members/${m.id}/state`, 'POST', { state: m.state === 'approved' ? 'suspended' : 'approved' }); await state.show() }) }, m.state === 'approved' ? 'Suspend' : 'Approve') : ''])), 'No applications.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Registration', input('reg', { required: true })), field('Car', input('name', { required: true })), field('Bay', input('bay', { required: true }))), h('div', { class: 'row' }, field('Power', select('power', [['petrol', 'Petrol'], ['diesel', 'Diesel'], ['hybrid', 'Hybrid'], ['electric', 'Electric']], 'electric')), field('An hour', input('hour', { type: 'number', step: '0.01', value: 6 })), field('A mile', input('per_mile', { type: 'number', step: '0.01', value: 0.25 })), field('Odometer', input('odometer', { type: 'number', value: 0 })))], 'Add or update car', async (v) => { await api('/cars', 'POST', { ...v, hour: toCents(v.hour), per_mile: toCents(v.per_mile), odometer: Number(v.odometer) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: s.club, required: true })), h('div', { class: 'row' }, field('Late surcharge an hour, cents', input('lateHour', { type: 'number', value: s.lateHour })), field('Refuel fee, cents', input('refuel', { type: 'number', value: s.refuel }))), h('div', { class: 'row' }, field('Longest booking, hours', input('maxHours', { type: 'number', value: s.maxHours })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Motorloan', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => (q.has('cars') ? carsPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
