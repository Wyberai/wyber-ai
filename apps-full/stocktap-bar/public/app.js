import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { 'to count': '', low: 'bad', counted: 'good' }
const shelf = () => h('div', { class: 'shelf' }, Array.from({ length: 8 }, (_, i) => h('i', { style: `--i:${i}` })))

const tabs = {
  count: { label: 'Count', icon: '🍸', async render(state) {
    const d = await api('/bar')
    const set = (i, tenths) => guard(async () => { await send(`/items/${i.id}/count`, 'POST', { tenths: Math.max(0, tenths) }); await state.show() })
    const shelves = [...new Set(d.items.map((i) => i.shelf))]
    return [shelf(), ring(d.items.filter((i) => i.done).length, d.items.length, 'counted'), ...shelves.map((s) => h('div', { class: 'stack' }, h('h2', {}, s), d.items.filter((i) => i.shelf === s).map((i) => sheet('', h('div', { class: 'row between' }, h('strong', {}, i.name), badge(i.stage, tone[i.stage])), h('p', { class: 'muted' }, `${i.done ? 'Counted' : 'Last'} ${(i.have / 10).toFixed(1)} · par ${i.par}`), h('div', { class: 'row' }, h('button', { 'aria-label': `${i.name} a tenth less`, onclick: set(i, i.have - 1) }, '−.1'), h('button', { 'aria-label': `${i.name} a tenth more`, onclick: set(i, i.have + 1) }, '+.1'), h('button', { onclick: set(i, i.have - 10) }, '−1'), h('button', { onclick: set(i, i.have + 10) }, '+1'), h('button', { class: 'primary', onclick: set(i, i.have) }, 'Same')))))), d.items.length > 0 && h('button', { class: 'primary', disabled: d.closed, onclick: guard(async () => { await api('/close', 'POST', {}); await state.show('nights') }) }, d.closed ? 'Tonight is closed' : 'Close the night'), !d.items.length && sheet('', h('p', {}, 'Add bottles on the Bottles tab.'))]
  } },
  order: { label: 'Order', icon: '📦', async render() {
    const d = await api('/bar')
    return d.order.length ? d.order.map((o) => { const words = `${d.bar} order\n` + o.lines.map((l) => `${l.bottles} x ${l.name}`).join('\n'); return sheet(o.supplier, o.lines.map((l) => h('div', { class: 'row between' }, h('span', {}, `${l.bottles} × ${l.name}`), h('span', {}, money(l.cost, d.currency)))), h('p', {}, h('strong', {}, money(o.total, d.currency))), h('button', { onclick: guard(async () => { await navigator.clipboard.writeText(words) }) }, 'Copy order')) }) : sheet('', h('p', {}, 'Nothing to order from the last count.'))
  } },
  nights: { label: 'Nights', icon: '🌙', async render() {
    const d = await api('/bar')
    return d.closes.length ? d.closes.map((c) => sheet(c.date, h('p', {}, `${money(c.used_cost, d.currency)} used · closed by ${c.who}`), c.lines.filter((l) => l.used).map((l) => h('p', { class: l.used < 0 ? 'error' : 'muted' }, l.used < 0 ? `${l.name}: ${(-l.used / 10).toFixed(1)} more than expected. Check the count or a delivery.` : `${l.name}: ${(l.used / 10).toFixed(1)}`)))) : sheet('', h('p', {}, 'No nights closed yet.'))
  } },
  bottles: { label: 'Bottles', icon: '🍾', async render(state) {
    const d = await api('/bar')
    const owner = state.me.role === 'owner'
    const delivery = (i) => () => { const x = dialog(`Delivery: ${i.name}`, form([field('Bottles', input('bottles', { type: 'number', min: 1, value: 6 }))], 'Take in', async (v) => { await api(`/items/${i.id}/delivery`, 'POST', { bottles: Number(v.bottles) }); x.close(); await state.show() })) }
    return [...d.items.map((i) => h('div', { class: 'card row between' }, h('span', {}, `${i.name} · ${i.supplier}`), h('span', { class: 'row' }, h('button', { onclick: delivery(i) }, 'Delivery'), owner && h('button', { class: 'ghost', 'aria-label': `Remove ${i.name}`, onclick: guard(async () => { if (confirm(`Remove ${i.name}?`)) { await api(`/items/${i.id}`, 'DELETE'); await state.show() } }) }, '✕')))), owner && sheet('Add a bottle', form([field('Name', input('name', { required: true })), field('Shelf', input('shelf', { required: true, value: state.shelf ?? 'Back bar' })), field('Supplier', input('supplier')), h('div', { class: 'row' }, field('Par, bottles', input('par', { type: 'number', value: 3 })), field('Cost each', input('cost', { type: 'number', step: '0.01' })))], 'Add', async (v) => { state.shelf = v.shelf; await api('/items', 'POST', { ...v, par: Number(v.par), cost: toCents(v.cost || 0) }); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Stocktap Bar', tabs }).show()
