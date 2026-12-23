import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, when, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const qty = (p) => h('span', { class: 'qty' + (p.stock === 0 ? ' out' : p.stock <= p.reorderAt ? ' low' : '') }, p.stock)

function moveDialog(state, p, kind = 'receive') {
  const where = state.data.locations.map((l) => [l.id, l.name])
  const to = field('To', select('toId', where, where[1]?.[0] ?? where[0][0]))
  const cost = field(`Unit cost (${currency})`, input('cost', { type: 'number', step: '0.01', min: 0, value: p.cost / 100 }))
  const what = select('kind', [['receive', 'Received'], ['issue', 'Sold or used'], ['transfer', 'Moved between locations'], ['count', 'Counted on the shelf']], kind)
  const sync = () => { to.hidden = what.value !== 'transfer'; cost.hidden = what.value !== 'receive' }
  what.addEventListener('change', sync)
  sync()
  const d = dialog(`${p.sku} · ${p.name}`, form([field('What happened', what), field('Location', select('locationId', where, where.find((l) => l[0] === 'main')?.[0] ?? where[0][0])), to, field('Quantity', input('qty', { type: 'number', min: 0, step: 1, required: true })), cost, field('Note', input('note'))],
    'Record', async (v) => { await api('/moves', 'POST', { ...v, productId: p.id, qty: Number(v.qty), cost: v.kind === 'receive' ? toCents(v.cost) : undefined }); d.close(); await state.show(); toast('Recorded') }))
}

async function productDialog(state, p) {
  const history = p ? await api(`/products/${p.id}/history`) : null
  const d = dialog(p ? p.name : 'New product', h('div', { class: 'stack' },
    p && h('div', { class: 'row' }, history.byLocation.map((l) => badge(`${l.name}: ${l.stock}`)), h('button', { class: 'primary', onclick: () => { d.close(); moveDialog(state, p) } }, 'Record movement')),
    form([field('SKU', input('sku', { required: true, value: p?.sku })), field('Name', input('name', { required: true, value: p?.name })), field('Category', input('category', { value: p?.category })),
      field(`Selling price (${currency})`, input('price', { type: 'number', step: '0.01', min: 0, value: p ? p.price / 100 : 0 })), !p && field(`Cost (${currency})`, input('cost', { type: 'number', step: '0.01', min: 0, value: 0 })),
      field('Reorder when stock reaches', input('reorderAt', { type: 'number', min: 0, value: p?.reorderAt ?? 0 })), field('Order this many', input('reorderQty', { type: 'number', min: 0, value: p?.reorderQty ?? 0 })),
      field('Supplier', select('supplierId', [['', 'None'], ...state.data.suppliers.map((s) => [s.id, s.name])], p?.supplierId ?? ''))],
    'Save product', async (v) => { await api('/products' + (p ? '/' + p.id : ''), p ? 'PATCH' : 'POST', { ...v, price: toCents(v.price), cost: v.cost === undefined ? undefined : toCents(v.cost), reorderAt: Number(v.reorderAt), reorderQty: Number(v.reorderQty) }); d.close(); await state.show() }),
    p && state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm('Archive this product?')) return; await api('/products/' + p.id, 'DELETE'); d.close(); await state.show() }) }, 'Archive'),
    p && table(['When', 'What', 'Where', 'Qty', 'Who'], history.moves.map((m) => tr([when(m.at), m.note ? `${m.kind} · ${m.note}` : m.kind, m.location, h('span', { class: m.qty > 0 ? 'plus' : 'minus' }, m.qty > 0 ? '+' + m.qty : m.qty), m.who])), 'No movements yet.')))
}

const screens = {
  stock: { label: 'Stock', async render(state) {
    const rows = await api('/products')
    const list = h('div')
    const draw = (q = '') => list.replaceChildren(table(['SKU', 'Product', 'In stock', 'Due in', 'Cost', 'Price', ''], rows.filter((p) => `${p.sku} ${p.name} ${p.category}`.toLowerCase().includes(q.toLowerCase())).map((p) => tr([p.sku, p.name, qty(p), p.incoming || '—', cash(p.cost), cash(p.price), h('button', { onclick: (e) => { e.stopPropagation(); moveDialog(state, p) } }, 'Move')], guard(() => productDialog(state, p)))), 'Add your first product.'))
    draw()
    return [head('Stock', h('button', { onclick: () => downloadCsv('stock.csv', [['sku', 'name', 'category', 'stock', 'cost', 'price'], ...rows.map((p) => [p.sku, p.name, p.category, p.stock, p.cost / 100, p.price / 100])]) }, 'Export CSV'), h('button', { class: 'primary', onclick: guard(() => productDialog(state)) }, 'New product')),
      h('input', { type: 'search', placeholder: 'Type or scan a SKU or name', 'aria-label': 'Search products', oninput: (e) => draw(e.target.value) }), list]
  } },
  orders: { label: 'Purchase orders', async render(state) {
    const [orders, products] = await Promise.all([api('/orders'), api('/products')])
    const openOrder = (o) => {
      const act = (path, method = 'POST', body = {}) => guard(async () => { await api(`/orders/${o.id}${path}`, method, body); d.close(); await state.show() })
      const expecting = ['ordered', 'part'].includes(o.status)
      const d = dialog(`Order ${o.number} · ${o.supplier}`, h('div', { class: 'stack' }, h('p', {}, badge(o.status), ` ${cash(o.total)}`),
        expecting ? form([...o.lines.map((l) => field(`${l.name} (${l.received} of ${l.qty} in)`, input(l.id, { type: 'number', min: 0, max: l.qty - l.received, value: l.qty - l.received }))), field('Put into', select('locationId', state.data.locations.map((l) => [l.id, l.name]), 'main'))],
          'Receive goods', async ({ locationId, ...lines }) => { await api(`/orders/${o.id}/receive`, 'POST', { locationId, lines: Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, Number(v)])) }); d.close(); await state.show(); toast('Booked into stock') })
          : table(['Item', 'Qty', 'Unit cost'], o.lines.map((l) => tr([`${l.sku} ${l.name}`, l.qty, cash(l.unitCost)])), ''),
        o.status === 'draft' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: act('/send') }, 'Send to supplier'), h('button', { onclick: act('', 'DELETE') }, 'Delete draft'))))
    }
    const manual = () => {
      if (!state.data.suppliers.length) return toast('Add a supplier first', true)
      const d = dialog('New order', form([field('Supplier', select('supplierId', state.data.suppliers.map((s) => [s.id, s.name]), state.data.suppliers[0].id)), field('Product', select('productId', products.map((p) => [p.id, `${p.sku} ${p.name}`]), products[0]?.id)), field('Quantity', input('qty', { type: 'number', min: 1, required: true }))], 'Create draft', async (v) => { await api('/orders', 'POST', { supplierId: v.supplierId, lines: [{ productId: v.productId, qty: Number(v.qty) }] }); d.close(); await state.show() }))
    }
    return [head('Purchase orders', h('button', { onclick: guard(async () => { const r = await api('/reorder', 'POST', {}); toast(r.drafted ? `${r.drafted} drafts created` : 'Nothing needs ordering'); await state.show() }) }, 'Draft what is low'), h('button', { class: 'primary', onclick: manual }, 'New order')),
      table(['Order', 'Supplier', 'Status', 'Lines', 'Total'], orders.map((o) => tr([o.number, o.supplier, badge(o.status, o.status === 'received' ? 'good' : o.status === 'draft' ? '' : 'warn'), o.lines.length, cash(o.total)], () => openOrder(o))), 'No orders yet.')]
  } },
  suppliers: { label: 'Suppliers', async render(state) {
    const add = () => { const d = dialog('New supplier', form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email' })), field('Days to deliver', input('leadDays', { type: 'number', value: 7, min: 0 }))], 'Save', async (v) => { await api('/suppliers', 'POST', { ...v, leadDays: Number(v.leadDays) }); d.close(); await state.show() })) }
    return [head('Suppliers', h('button', { class: 'primary', onclick: add }, 'New supplier')), table(['Name', 'Email', 'Lead time'], state.data.suppliers.map((s) => tr([s.name, s.email, s.leadDays + ' days'])), 'No suppliers yet.')]
  } },
  reports: { label: 'Reports', async render() {
    const r = await api('/report')
    return [head('Reports'), h('div', { class: 'stats' }, stat('Stock at cost', cash(r.stockValue)), stat('Stock at selling price', cash(r.retailValue)), stat('At or below reorder', r.low), stat('Out of stock', r.out)),
      h('div', { class: 'split' }, bars('Value by category', r.byCategory, cash), bars('Used most, last 30 days', r.fastest))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' },
      h('div', { class: 'card stack' }, h('h2', {}, 'Business'), form([field('Name', input('business', { value: state.data.business, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })),
      h('div', { class: 'card stack' }, h('h2', {}, 'Locations'), state.data.locations.map((l) => h('div', {}, l.name)), form([field('New location', input('name', { required: true }))], 'Add location', async (v) => { await api('/locations', 'POST', v); await state.show() })),
      await adminCards(state.show))]
  } },
}

const { show } = shell({ root, appName: 'Stockpilot', screens, load: async () => {
  const [s, locations, suppliers] = await Promise.all([api('/settings'), api('/locations'), api('/suppliers')])
  currency = s.currency
  return { title: s.business, business: s.business, locations, suppliers }
} })
guard(show)()
