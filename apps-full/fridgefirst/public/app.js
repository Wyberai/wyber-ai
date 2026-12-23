import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge, bars, stat, money, toCents } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const fridge = () => h('div', { class: 'fridge' }, h('div', { class: 'inside' }, h('span', {}, '🥕'), h('span', {}, '🥛'), h('span', {}, '🧀')), h('div', { class: 'door' }))
const left = (f) => (f.days < 0 ? `${-f.days} days past` : f.days === 0 ? 'today' : `${f.days} days`)
const act = (state, path, body = {}) => guard(async () => { await send(path, 'POST', body); await state.show() })

const tabs = {
  first: { label: 'Eat first', icon: '🥕', async render(state) {
    const d = await api('/kitchen')
    const gone = (f, how) => () => act(state, `/food/${f.id}/gone`, { how, again: confirm(`Put ${f.name} on the shopping list?`) })()
    return [fridge(), ...d.food.map((f) => sheet('', h('div', { class: 'row between' }, h('strong', {}, f.name), badge(left(f), f.days < 0 ? 'bad' : f.days <= 2 ? 'warn' : 'good')), h('p', { class: 'muted' }, [f.where_, f.amount, `use by ${f.use_by}`].filter(Boolean).join(' · ')), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: gone(f, 'eaten') }, 'Eaten'), f.where_ !== 'Freezer' && h('button', { onclick: act(state, `/food/${f.id}/freeze`) }, 'Freeze'), h('button', { class: 'ghost', onclick: gone(f, 'binned') }, 'Binned')))), !d.food.length && sheet('', h('p', {}, 'Nothing in. Add what you have.'))]
  } },
  add: { label: 'Add', icon: '➕', async render(state) {
    const d = await api('/kitchen')
    return [sheet('Put something in', form([field('Food', input('name', { required: true })), h('div', { class: 'row' }, field('Where', select('where_', d.places.map((p) => [p, p]), state.where ?? 'Fridge')), field('How much', input('amount'))), field('Use by (leave blank to estimate)', input('use_by', { type: 'date' })), field('Cost', input('cost', { type: 'number', step: '0.01' }))], 'Add', async (v) => { state.where = v.where_; await send('/food', 'POST', { ...v, cost: toCents(v.cost || 0) }); await state.show() })), sheet('', h('p', { class: 'muted' }, 'Estimated dates are a guide. The packet, your nose and your eyes come first.'))]
  } },
  list: { label: 'Shop', icon: '🛒', async render(state) {
    const d = await api('/kitchen')
    return [sheet('Shopping list', d.shopping.map((s) => h('label', { class: s.ticked ? 'row done' : 'row' }, h('input', { type: 'checkbox', checked: !!s.ticked, onchange: act(state, `/shopping/${s.id}/tick`) }), s.name)), form([field('Add item', input('name', { required: true }))], 'Add', async (v) => { await send('/shopping', 'POST', v); await state.show() }), d.shopping.some((s) => s.ticked) && h('button', { onclick: act(state, '/shopping/clear') }, 'Clear ticked'))]
  } },
  waste: { label: 'Waste', icon: '🗑', async render() {
    const d = await api('/kitchen'), w = d.waste
    return [h('div', { class: 'stats' }, stat('Eaten', w.eaten), stat('Binned', w.binned), stat('Used up', w.saved === null ? '-' : `${w.saved}%`), stat('Money binned', money(w.lost, d.currency))), w.worst.length ? bars('Binned most, last 30 days', w.worst) : sheet('', h('p', {}, 'Nothing binned in the last 30 days.'))]
  } },
}

phone({ root: $('#root'), appName: 'Fridgefirst', tabs }).show()
