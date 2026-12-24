import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const today = () => new Date().toLocaleDateString('en-CA')
const tone = { ready: 'good', out: 'warn', 'off road': 'bad', 'not legal': 'bad' }

function vehicleForm(state, v) {
  const d = dialog(v ? v.plate : 'New vehicle', form([field('Registration', input('plate', { required: true, value: v?.plate })), field('What it is', input('name', { required: true, value: v?.name })), !v && field('Odometer (km)', input('odometer', { type: 'number', value: 0 })), field('Service every (km)', input('everyKm', { type: 'number', value: v?.everyKm ?? 10000 })), field('or every (days)', input('everyDays', { type: 'number', value: v?.everyDays ?? 365 })), field('Insured until', input('insurance', { type: 'date', value: v?.insurance ?? '' })), field('Inspection due', input('inspection', { type: 'date', value: v?.inspection ?? '' }))], 'Save', async (f) => { await api('/vehicles' + (v ? '/' + v.id : ''), v ? 'PATCH' : 'POST', { ...f, odometer: f.odometer === undefined ? undefined : Number(f.odometer), everyKm: Number(f.everyKm), everyDays: Number(f.everyDays) }); d.close(); await state.show() }))
}

async function openVehicle(state, id) {
  const v = await api('/vehicles/' + id)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await openVehicle(state, id) }
  const d = dialog(`${v.plate} · ${v.name}`, h('div', { class: 'stack' },
    h('div', { class: 'row' }, badge(v.state, tone[v.state]), v.alerts.map((a) => badge(a.text, a.bad ? 'bad' : 'warn'))),
    h('div', { class: 'odo' }, String(v.odometer).padStart(6, '0').split('').map((c) => h('i', {}, c)), ' km'),
    boss && h('button', { onclick: () => { d.close(); vehicleForm(state, v) } }, 'Edit details'),
    h('h3', {}, 'Faults'), v.defects.map((x) => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('b', {}, x.what), x.fixedAt ? badge('fixed', 'good') : badge(x.unsafe ? 'unsafe' : 'open', x.unsafe ? 'bad' : 'warn')), h('small', { class: 'muted' }, `${x.who} · ${when(x.at)}${x.fix ? ' · ' + x.fix : ''}`), boss && !x.fixedAt && form([field('What was done', input('fix', { required: true }))], 'Mark fixed', async (f) => { await api(`/defects/${x.id}/fix`, 'POST', f); await again() }))),
    form([field('Report a fault', input('what', { required: true })), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'unsafe' }), 'Unsafe to drive')], 'Report', async (f) => { await api('/defects', 'POST', { vehicleId: id, what: f.what, unsafe: !!f.unsafe }); await again() }),
    h('h3', {}, 'Costs'), form([h('div', { class: 'row' }, field('Type', select('kind', ['fuel', 'service', 'repair', 'tyres', 'insurance', 'other'].map((k) => [k, k]), 'fuel')), field(`Cost (${currency})`, input('amount', { type: 'number', step: '0.01', required: true })), field('Odometer', input('km', { type: 'number' })), field('Litres', input('litres', { type: 'number', step: '0.01' })))], 'Record', async (f) => { await api('/costs', 'POST', { ...f, vehicleId: id, amount: toCents(f.amount) }); await again() }),
    table(['Date', 'Type', 'Cost', 'Odometer', 'By'], v.costs.map((c) => tr([c.date, c.kind, cash(c.amount), c.km ?? '—', c.who])), 'Nothing recorded.'),
    boss && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm('Remove this vehicle from the fleet?')) return; await api('/vehicles/' + id, 'DELETE'); d.close(); await state.show() }) }, 'Sold or scrapped')))
}

const screens = {
  fleet: { label: 'Fleet', async render(state) {
    const rows = await api('/vehicles')
    return [head('Fleet', state.me.role === 'owner' && h('button', { class: 'primary', onclick: () => vehicleForm(state) }, 'New vehicle')),
      h('div', { class: 'stats' }, stat('Ready', rows.filter((v) => v.state === 'ready').length), stat('Out', rows.filter((v) => v.state === 'out').length), stat('Cannot be used', rows.filter((v) => v.state === 'off road' || v.state === 'not legal').length)),
      h('div', { class: 'garage' }, rows.map((v) => h('button', { class: 'bay ' + v.state.replace(' ', '-'), onclick: guard(() => openVehicle(state, v.id)) }, h('span', { class: 'plate' }, v.plate), h('b', {}, v.name), h('span', { class: 'row' }, badge(v.outWith ? `out: ${v.outWith}` : v.state, tone[v.state])), h('i', { class: 'gauge', title: 'Distance to next service' }, h('u', { style: `width:${Math.max(0, Math.min(100, 100 - v.kmLeft / v.everyKm * 100))}%` })), v.alerts.map((a) => h('small', { class: a.bad ? 'alert' : 'soon' }, a.text)))))]
  } },
  bookings: { label: 'Bookings', async render(state) {
    const [rows, fleet] = await Promise.all([api('/bookings'), api('/vehicles')])
    const add = () => { const d = dialog('Book a vehicle', form([field('Vehicle', select('vehicleId', fleet.map((v) => [v.id, `${v.plate} ${v.name}`]), fleet[0]?.id)), field('From', input('first', { type: 'date', required: true, value: today(), min: today() })), field('To', input('last', { type: 'date', required: true, value: today(), min: today() })), field('What for', input('purpose', { required: true }))], 'Book', async (f) => { await api('/bookings', 'POST', f); d.close(); await state.show() })) }
    const keys = (b, path, label) => h('button', { class: 'primary', onclick: guard(async () => { const km = prompt('Odometer now (km)', fleet.find((v) => v.id === b.vehicleId)?.odometer); if (km === null) return; await api(`/bookings/${b.id}/${path}`, 'POST', { km: Number(km) }); await state.show() }) }, label)
    return [head('Bookings', h('button', { class: 'primary', onclick: add }, 'Book a vehicle')), table(['From', 'To', 'Vehicle', 'Who', 'What for', ''], rows.map((b) => { const mine = b.userId === state.me.id || state.me.role === 'owner'; return tr([b.first, b.last, b.plate, b.name, b.purpose, b.inKm != null ? badge(`back · ${b.inKm - b.outKm} km`, 'good') : !mine ? '' : b.outKm != null ? keys(b, 'back', 'Return') : h('span', { class: 'row' }, b.first <= today() && b.last >= today() && keys(b, 'out', 'Take keys'), h('button', { class: 'ghost', onclick: guard(async () => { await api('/bookings/' + b.id, 'DELETE'); await state.show() }) }, 'Cancel'))]) }), 'No bookings.')]
  } },
  costs: { label: 'Costs', owner: true, async render() {
    const r = await api('/report')
    return [head('Running costs'), h('div', { class: 'stats' }, stat('All recorded', cash(r.total))), table(['Vehicle', 'Spent', 'Litres per 100 km'], r.rows.map((x) => tr([x.plate, cash(x.total), x.per100 ?? '—'])), ''), bars('By type', r.byKind, cash)]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const { show } = shell({ root, appName: 'Fleetnote', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(show)()
