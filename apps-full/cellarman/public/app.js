import { $, h, api, toast, dialog, field, input, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const q = (t) => +(t / 10).toFixed(1)
const tone = { full: 'good', running: '', 'on the way': 'warn', reorder: 'bad' }

const screens = {
  stock: { label: 'Stock', async render(state) {
    const d = await api('/stock')
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const boss = state.me.role === 'owner'
    const suppliers = [...new Set(d.lines.filter((l) => l.order).map((l) => l.supplier))]
    const receive = (o) => () => { const x = dialog('Delivery from ' + o.supplier, form([o.items.map((i) => field(`${i.name}, ordered ${q(i.qty)} ${i.unit}`, input('q_' + i.line, { type: 'number', step: '0.1', value: q(i.qty) })))], 'Book in', async (v) => { x.close(); await post(`/orders/${o.id}/receive`, { got: Object.fromEntries(o.items.map((i) => [i.line, Number(v['q_' + i.line])])) }) })) }
    const addLine = () => { const x = dialog('New line', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Area', input('area', { value: 'Spirits' })), field('Supplier', input('supplier', { required: true })), field('Unit', input('unit', { value: 'bottle' }))), h('div', { class: 'row' }, field('Cost a unit', input('cost', { type: 'number', step: '0.01', required: true })), field('Keep at least', input('par', { type: 'number', step: '0.1', required: true })), field('Sold in packs of', input('pack', { type: 'number', value: 1 })))], 'Add', async (v) => { await api('/lines', 'POST', { ...v, cost: toCents(v.cost), par: Number(v.par), pack: Number(v.pack) }); x.close(); await state.show() })) }
    return [head('Stock', boss && h('button', { onclick: addLine }, 'New line'), h('button', { class: 'primary', onclick: guard(async () => { if (!d.count) await api('/count', 'POST', {}); state.view = 'count'; await state.show() }) }, d.count ? 'Continue count' : 'Start count')), h('div', { class: 'stats' }, stat('Value on hand', cash(d.total)), stat('Lines to reorder', d.lines.filter((l) => l.order).length)),
      h('div', { class: 'rack' }, d.lines.map((l) => h('div', { class: 'slot' }, h('span', { class: 'bottle', 'aria-hidden': 'true' }, h('i', { style: `height:${Math.min(100, Math.round(l.on_hand / Math.max(1, l.par) * 100))}%` })), h('b', {}, l.name), h('small', {}, `${q(l.on_hand)} of ${q(l.par)} ${l.unit}`), badge(l.status, tone[l.status])))),
      boss && suppliers.length > 0 && h('div', { class: 'card row' }, h('b', {}, 'Order now:'), suppliers.map((s) => h('button', { class: 'primary', onclick: guard(() => post('/orders', { supplier: s })) }, s))),
      h('h2', {}, 'Orders'), table(['Date', 'Supplier', 'Lines', 'Total', ''], d.orders.map((o) => tr([o.date, o.supplier, o.items.map((i) => `${q(i.qty)} × ${i.name}`).join(', '), cash(o.total), o.stage === 'sent' ? h('button', { onclick: receive(o) }, 'Receive') : o.short ? badge('short delivered', 'bad') : badge('received', 'good')])), 'No orders.')]
  } },
  count: { label: 'Count', async render(state) {
    const [d, past] = await Promise.all([api('/stock'), api('/counts')])
    const c = d.count
    const save = (r) => guard(async (e) => { const row = e.target.closest('.count'); const [counted, sold] = row.querySelectorAll('input'); if (counted.value === '') return; await api('/count/row', 'POST', { line: r.line, counted: Number(counted.value), sold: Number(sold.value || 0) }); row.classList.add('saved') })
    return [head('Count', c ? h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/count/close', 'POST', {}); toast(r.loss ? `Count closed. Missing stock worth ${cash(-r.loss)}` : 'Count closed'); await state.show() }) }, 'Close count') : h('button', { class: 'primary', onclick: guard(async () => { await api('/count', 'POST', {}); await state.show() }) }, 'Start count')),
      c && h('div', { class: 'stack' }, h('p', {}, 'Enter what is on the shelf, and what the till says was sold since the last count.'), c.rows.map((r) => h('div', { class: 'count' + (r.counted != null ? ' saved' : '') }, h('span', {}, h('b', {}, r.name), h('br'), h('small', {}, `${r.area} · book ${q(r.expected)} ${r.unit}`)), h('input', { type: 'number', step: '0.1', min: 0, value: r.counted == null ? '' : q(r.counted), 'aria-label': `Counted ${r.name}`, placeholder: 'on shelf', onchange: save(r) }), h('input', { type: 'number', step: '0.1', min: 0, value: r.sold ? q(r.sold) : '', 'aria-label': `Sold ${r.name}`, placeholder: 'sold', onchange: save(r) })))),
      h('h2', {}, 'Past counts'), past.map((p) => h('details', { class: 'card' }, h('summary', {}, `${p.date} · ${p.who} · ${p.loss ? 'loss ' + cash(-p.loss) : 'no loss'}`), table(['Line', 'Expected', 'Counted', 'Difference', 'Value'], p.rows.map((r) => tr([r.name, q(r.expected - r.sold), q(r.counted), r.variance ? badge(String(q(r.variance)), r.variance < 0 ? 'bad' : 'warn') : '0', cash(r.varianceValue)])), ''))), !past.length && h('p', { class: 'muted' }, 'No finished counts yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Bar'), form([field('Name', input('bar', { value: state.data.bar, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Cellarman', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.bar, ...s } } })
guard(() => app.show())()
