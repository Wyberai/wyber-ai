import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge, bars, stat, money, toCents, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const dial = () => h('div', { class: 'dial' }, h('i'), h('span', {}, '⛽'))
const pickCar = (d, state) => { const s = select('car', d.cars.map((c) => [c.id, c.name]), state.car ?? d.cars[0].id); s.addEventListener('change', () => { state.car = s.value; state.show() }); return s }
const current = (d, state) => d.cars.find((c) => c.id === state.car) ?? d.cars[0]
const none = () => sheet('', h('p', {}, 'Add a vehicle on the Costs tab.'))

const tabs = {
  fill: { label: 'Fill', icon: '⛽', async render(state) {
    const d = await api('/garage')
    if (!d.cars.length) return [dial(), none()]
    const c = current(d, state)
    return [dial(), sheet('Log a fill', field('Vehicle', pickCar(d, state)), form([field('Odometer', input('odometer', { type: 'number', required: true, min: 0, inputmode: 'numeric', placeholder: c.fills[0] ? `last ${c.fills[0].odometer}` : '' })), h('div', { class: 'row' }, field('Litres', input('litres', { type: 'number', step: '0.01', required: true })), field('Total paid', input('cost', { type: 'number', step: '0.01', required: true }))), h('label', { class: 'row' }, input('full', { type: 'checkbox', checked: true }), 'Filled to the top')], 'Save fill', async (v) => { await send('/fills', 'POST', { car: c.id, odometer: Number(v.odometer), ml: Math.round(Number(v.litres) * 1000), cost: toCents(v.cost), full: !!v.full }); await state.show() })), ...c.fills.slice(0, 12).map((f) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${(f.ml / 1000).toFixed(1)} L · ${money(f.cost, d.currency)}`), badge(f.stage, f.stage === 'checked' ? 'good' : f.stage === 'pending' ? 'warn' : '')), h('p', { class: 'muted' }, `${f.date} · ${f.odometer} km · ${f.who}${f.economy !== null ? ` · ${f.economy} L/100 km` : f.full_ ? '' : ' · part fill'}`), state.me.role === 'owner' && h('div', { class: 'row' }, f.stage === 'pending' && h('button', { onclick: guard(async () => { await api(`/fills/${f.id}/check`, 'POST', {}); await state.show() }) }, 'Checked'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this fill?')) { await api(`/fills/${f.id}`, 'DELETE'); await state.show() } }) }, 'Delete'))))]
  } },
  real: { label: 'Real cost', icon: '📊', async render(state) {
    const d = await api('/garage')
    if (!d.cars.length) return [none()]
    const c = current(d, state)
    return [pickCar(d, state), h('div', { class: 'stats' }, stat('Per km', c.perKm === null ? '-' : money(c.perKm, d.currency)), stat('Fuel', money(c.fuel, d.currency)), stat('Other', money(c.other, d.currency))), c.economy.length ? bars('Litres per 100 km', c.economy) : sheet('', h('p', {}, 'Economy appears after two full tanks.')), h('p', { class: 'muted' }, 'Per km leaves out the first fill, which fuelled distance not yet measured.'), h('button', { onclick: guard(async () => downloadCsv('fuelbook.csv', (await api('/export')).rows)) }, 'Download everything')]
  } },
  costs: { label: 'Costs', icon: '🔧', async render(state) {
    const d = await api('/garage')
    const addCar = state.me.role === 'owner' && sheet('Add a vehicle', form([field('Name', input('name', { required: true })), field('Registration', input('reg'))], 'Add vehicle', async (v) => { await api('/cars', 'POST', v); await state.show() }))
    if (!d.cars.length) return [addCar || none()]
    const c = current(d, state)
    return [pickCar(d, state), ...c.renewals.map((r) => h('div', { class: 'card row between' }, h('span', { class: r.soon ? 'error' : '' }, `${r.what}: ${r.due}`), h('button', { class: 'ghost', 'aria-label': `Remove ${r.what}`, onclick: guard(async () => { await api(`/renewals/${r.id}`, 'DELETE'); await state.show() }) }, '✕'))), sheet('Add a cost', form([field('What for', input('what', { required: true, placeholder: 'Tyres' })), field('Amount', input('amount', { type: 'number', step: '0.01', required: true }))], 'Add cost', async (v) => { await api('/costs', 'POST', { car: c.id, what: v.what, amount: toCents(v.amount) }); await state.show() })), sheet('Remind me', form([field('What', input('what', { required: true, placeholder: 'Insurance' })), field('Due', input('due', { type: 'date', required: true }))], 'Add reminder', async (v) => { await api('/renewals', 'POST', { car: c.id, ...v }); await state.show() })), c.costs.length > 0 && sheet('Spent', c.costs.map((x) => h('p', {}, `${x.date} · ${x.what} · ${money(x.amount, d.currency)}`))), addCar]
  } },
}

phone({ root: $('#root'), appName: 'Fuelbook', tabs }).show()
