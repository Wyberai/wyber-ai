import { $, h, api, field, input, form, toast } from '/kit.js'
import { guard, badge, bars, stat, money, toCents, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const awning = () => h('div', { class: 'awning' }, h('i'))

const tabs = {
  till: { label: 'Till', icon: '🧺', async render(state) {
    const d = await api('/till')
    if (!d.day || d.day.stage !== 'open') return [awning(), sheet('Open the till', form([field('Which market', input('market', { required: true })), field('Float in the tin', input('float', { type: 'number', step: '0.01', value: 0 }))], 'Start selling', async (v) => { await api('/days', 'POST', { market: v.market, float: toCents(v.float || 0) }); await state.show() }))]
    state.basket ??= {}
    const total = h('strong', { class: 'huge' })
    const lines = h('div', {})
    const draw = () => { const entries = Object.entries(state.basket); total.textContent = money(entries.reduce((t, [pid, q]) => t + (d.products.find((p) => p.id === pid)?.price ?? 0) * q, 0), d.currency); lines.replaceChildren(...entries.map(([pid, q]) => h('button', { class: 'chip', onclick: () => { if (q > 1) state.basket[pid] = q - 1; else delete state.basket[pid]; draw() } }, `${d.products.find((p) => p.id === pid)?.name} ×${q} −`))) }
    draw()
    const pay = (method) => guard(async () => { const items = Object.entries(state.basket).map(([id_, qty]) => ({ id: id_, qty })); if (!items.length) return toast('Tap something first'); await send('/sales', 'POST', { items, method, ref: crypto.randomUUID() }); state.basket = {}; toast('Sold'); await state.show() })
    return [awning(), h('div', { class: 'goods' }, d.products.map((p) => h('button', { class: 'good', disabled: p.stock === 0, onclick: () => { state.basket[p.id] = (state.basket[p.id] ?? 0) + 1; draw() } }, h('span', {}, p.name), h('small', {}, `${money(p.price, d.currency)}${p.stock === null ? '' : ` · ${p.stock} left`}`)))), !d.products.length && sheet('', h('p', {}, 'Add what you sell on the Stock tab.')), sheet('', h('div', { class: 'row between' }, h('span', {}, 'This sale'), total), lines, h('div', { class: 'row' }, d.methods.map((m) => h('button', { class: 'primary', onclick: pay(m) }, m[0].toUpperCase() + m.slice(1)))))]
  } },
  day: { label: 'Day', icon: '📒', async render(state) {
    const d = await api('/till')
    const block = (v) => { const count = () => { const x = prompt('Cash in the tin now?', (v.expected / 100).toFixed(2)); if (x !== null) guard(async () => { await api(`/days/${v.id}/count`, 'POST', { counted: toCents(x), note: prompt('Note (optional)') ?? '' }); await state.show() })() }; return sheet(`${v.market} · ${v.date}`, h('div', { class: 'row between' }, h('span', {}, `Takings ${money(v.total, d.currency)}`), badge(v.stage, v.stage === 'banked' ? 'good' : v.stage === 'counted' ? 'warn' : '')), h('p', { class: 'muted' }, d.methods.map((m) => `${m} ${money(v.by[m], d.currency)}`).join(' · ')), h('p', {}, `Tin should hold ${money(v.expected, d.currency)}${v.counted === null ? '' : `, counted ${money(v.counted, d.currency)}`}`), v.difference ? h('p', { class: 'error' }, `${v.difference < 0 ? 'Short' : 'Over'} by ${money(Math.abs(v.difference), d.currency)}`) : null, v.note && h('p', { class: 'muted' }, v.note), v.stage !== 'banked' && h('button', { onclick: count }, v.stage === 'open' ? 'Close and count' : 'Count again'), v.stage === 'counted' && state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/days/${v.id}/bank`, 'POST', {}); await state.show() }) }, 'Banked'), v.stage === 'open' && v.sales.slice(0, 8).map((s) => h('div', { class: s.void_ ? 'row between voided' : 'row between' }, h('span', {}, `${s.lines.map((l) => `${l.name} ×${l.qty}`).join(', ')} · ${money(s.total, d.currency)} ${s.method}`), !s.void_ && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Void this sale?')) { await api(`/sales/${s.id}/void`, 'POST', {}); await state.show() } }) }, 'Void')))) }
    const top = d.day?.sold.length ? bars('Sold today', d.day.sold.slice(0, 6)) : null
    return [d.day && d.day.stage === 'open' && block(d.day), top, ...d.past.map(block), !d.day && !d.past.length && sheet('', h('p', {}, 'No market days yet.'))]
  } },
  stock: { label: 'Stock', icon: '🏷', async render(state) {
    const d = await api('/till')
    const own = state.me.role === 'owner'
    const low = d.products.filter((p) => p.stock !== null && p.stock <= 5).length
    return [h('div', { class: 'stats' }, stat('Things sold', d.products.length), stat('Running low', low)), own && sheet('Add or change an item', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Stock (blank if not counting)', input('stock', { type: 'number', min: 0 })))], 'Save', async (v) => { await api('/products', 'POST', { name: v.name, price: toCents(v.price), stock: v.stock }); await state.show() })), ...d.products.map((p) => h('div', { class: 'card row between' }, h('span', {}, `${p.name} · ${money(p.price, d.currency)}${p.stock === null ? '' : ` · ${p.stock} left`}`), own && h('button', { class: 'ghost', 'aria-label': `Remove ${p.name}`, onclick: guard(async () => { await api(`/products/${p.id}`, 'DELETE'); await state.show() }) }, '✕'))), h('button', { onclick: guard(async () => downloadCsv('sales.csv', (await api('/export')).rows)) }, 'Download all sales')]
  } },
}

phone({ root: $('#root'), appName: 'Marketday Till', tabs }).show()
