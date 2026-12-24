import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'in stock': 'good', 'order in': 'warn', discontinued: 'bad' }
const fitsText = (p) => p.fits.map((f) => `${f.make} ${f.model} ${f.from_year}-${f.to_year}`).join('; ')

async function findPage(q = {}) {
  const d = await api('/public/search?' + new URLSearchParams(q))
  const makes = Object.keys(d.vehicles)
  const make = select('make', [['', 'any make'], ...makes.map((m) => [m, m])], q.make ?? '')
  const model = select('model', [['', 'any model'], ...(d.vehicles[q.make] ?? []).map((m) => [m, m])], q.model ?? '')
  make.addEventListener('change', guard(() => findPage({ make: make.value })))
  const hold = (p) => () => { const x = dialog(p.name, form([h('div', { class: 'row' }, field('How many', input('qty', { type: 'number', value: 1, min: 1, max: 4 })), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Set it aside', async (v) => { const r = await api('/public/hold', 'POST', { ...v, qty: Number(v.qty), part: p.id }); x.close(); location.search = '?order=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.yard), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Make', make), field('Model', model), field('Year', input('year', { type: 'number', value: q.year ?? '' })), field('Or part number', input('q', { value: q.q ?? '' })))], 'Find parts', (v) => findPage(Object.fromEntries(Object.entries(v).filter(([, x]) => x))))), h('div', { class: 'shelf' }, d.parts.map((p, i) => h('article', { class: 'bin stack', style: `--i:${i}` }, h('span', { class: 'sku' }, p.sku), h('b', {}, p.name), h('small', {}, fitsText(p)), h('div', { class: 'row' }, h('b', {}, money(p.price, d.currency)), badge(p.stage === 'in stock' ? `${p.left} in stock` : p.stage, tone[p.stage])), p.stage === 'in stock' && h('button', { class: 'primary', onclick: hold(p) }, 'Hold')))), (q.make || q.q) && !d.parts.length && h('p', {}, 'Nothing matches. Ring us.')))
}
async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.yard), h('h1', {}, o.ref), badge(o.state, o.state === 'cancelled' ? 'bad' : 'good'), o.lines.map((l) => h('p', {}, `${l.qty} × ${l.sku} ${l.name}, ${money(l.price, o.currency)}`)), h('b', {}, money(o.total, o.currency))))
}

const screens = {
  counter: { label: 'Counter', async render(state) {
    const d = await api('/yard' + (state.q ? '?q=' + encodeURIComponent(state.q) : ''))
    const search = input('q', { type: 'search', placeholder: 'Part number or name', value: state.q ?? '' })
    search.addEventListener('change', async () => { state.q = search.value; await state.show() })
    const adjust = (p) => () => { const x = dialog(`${p.sku}, bin ${p.bin}`, form([field('Change (+ received, - removed)', input('qty', { type: 'number', required: true })), field('Why', input('why', { required: true }))], 'Record', async (v) => { await api(`/parts/${p.id}/stock`, 'POST', { qty: Number(v.qty), why: v.why }); x.close(); await state.show() })) }
    const sell = (p) => () => { const x = dialog(`Sell ${p.sku}`, form([h('div', { class: 'row' }, field('How many', input('qty', { type: 'number', value: 1 })), field('Customer', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Sold', async (v) => { const r = await api('/counter', 'POST', { name: v.name, email: v.email, lines: [{ part: p.id, qty: Number(v.qty) }] }); x.close(); toast(r.ref); await state.show() })) }
    const close = (o, s) => guard(async () => { await api(`/orders/${o.id}/close`, 'POST', { state: s }); await state.show() })
    return [head('Counter', search, h('a', { href: '/?find', target: '_blank' }, 'Customer search')), h('h2', {}, 'Held and today'), table(['Ref', 'Customer', 'Pick from', 'Total', ''], d.orders.map((o) => tr([o.ref, o.name, o.lines.map((l) => `${l.bin}: ${l.qty} × ${l.sku}`).join(', '), money(o.total, d.currency), o.state === 'held' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: close(o, 'collected') }, 'Collected'), h('button', { onclick: close(o, 'cancelled') }, 'Back in bin')) : badge(o.state)])), 'No orders today.'), h('h2', {}, 'Parts'), table(['Bin', 'Part', 'Name', 'Fits', 'Stock', 'Price', ''], d.parts.map((p) => tr([p.bin, p.sku, p.name, fitsText(p), badge(String(p.stock), tone[p.stage]), money(p.price, d.currency), h('div', { class: 'row' }, p.stock > 0 && h('button', { class: 'primary', onclick: sell(p) }, 'Sell'), h('button', { onclick: adjust(p) }, 'Count'))])), 'No parts found.')]
  } },
  stock: { label: 'Stock', async render(state) {
    const d = await api('/yard')
    const fit = () => { const x = dialog('Add a fitment', form([field('Part', select('part', d.parts.map((p) => [p.id, `${p.sku} ${p.name}`]), d.parts[0]?.id)), h('div', { class: 'row' }, field('Make', input('make', { required: true })), field('Model', input('model', { required: true }))), h('div', { class: 'row' }, field('From', input('from_year', { type: 'number', value: 2015 })), field('To', input('to_year', { type: 'number', value: 2022 })))], 'Add', async (v) => { await api(`/parts/${v.part}/fits`, 'POST', { ...v, from_year: Number(v.from_year), to_year: Number(v.to_year) }); x.close(); await state.show() })) }
    return [head('Stock', d.parts.length > 0 && h('button', { onclick: fit }, 'Add fitment')), h('h2', {}, 'Reorder'), table(['Part', 'Name', 'Bin', 'Stock', 'Reorder at'], d.reorder.map((r) => tr([r.sku, r.name, r.bin, r.stock, r.low])), 'Nothing to reorder.'), h('h2', {}, 'Movements'), table(['Part', 'Change', 'Why', 'Who', 'When'], d.moves.map((m) => tr([m.sku, m.qty > 0 ? `+${m.qty}` : m.qty, m.why, m.who, m.at.slice(0, 16).replace('T', ' ')])), 'No movements.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Part number', input('sku', { required: true })), field('Name', input('name', { required: true })), field('Bin', input('bin', { required: true }))), h('div', { class: 'row' }, field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Reorder at', input('low', { type: 'number', value: 2 })), field('Status', select('state', [['stocked', 'Stocked'], ['discontinued', 'Discontinued']], 'stocked'))), field('Older part numbers', input('replaces'))], 'Add or update part', async (v) => { await api('/parts', 'POST', { ...v, price: toCents(v.price), low: Number(v.low) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Yard'), form([field('Name', input('yard', { value: s.yard, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Sparepart Yard', screens, load: async () => { const s = await api('/settings'); return { title: s.yard, ...s } } })
guard(() => (q.has('find') ? findPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
