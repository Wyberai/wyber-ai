import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { intake: 'warn', catalogued: '', sold: 'good', unsold: 'bad', 'paid out': 'good' }
const today = () => new Date().toLocaleDateString('en-CA')

async function openLot(state, l) {
  const sales = (await api('/sales')).filter((s) => !s.closed)
  const done = async () => { d.close(); await state.show() }
  const d = dialog(l.lot_no ? `Lot ${l.lot_no} · ${l.title}` : l.title, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(l.stage, tone[l.stage]), h('span', { class: 'muted' }, `receipt ${l.n} · ${l.seller}`)), l.description && h('p', {}, l.description),
    ['intake', 'catalogued', 'unsold'].includes(l.stage) && (sales.length ? form([field('Sale', select('saleId', sales.map((s) => [s.id, `${s.title} · ${s.date}`]), l.sale_id ?? sales[0].id)), h('div', { class: 'row' }, field('Low estimate', input('low', { type: 'number', value: l.low / 100 })), field('High estimate', input('high', { type: 'number', value: l.high / 100 })), field('Reserve (secret)', input('reserve', { type: 'number', value: l.reserve / 100 })))], 'Catalogue', async (v) => { await api(`/lots/${l.n}/catalogue`, 'POST', { saleId: v.saleId, low: toCents(v.low), high: toCents(v.high), reserve: toCents(v.reserve || 0) }); await done() }) : h('p', {}, 'Create a sale to catalogue this.')),
    l.stage === 'catalogued' && [h('p', {}, l.topBid ? `Top bid ${cash(l.topBid.amount)} from ${l.topBid.name} (${l.bids})` : 'No bids yet'), form([h('div', { class: 'row' }, field('Bidder', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Amount', input('amount', { type: 'number', required: true })))], 'Book a bid', async (v) => { await api(`/lots/${l.n}/bid`, 'POST', { ...v, amount: toCents(v.amount) }); await done() }), form([h('div', { class: 'row' }, field('Hammer price (0 if unsold)', input('hammer', { type: 'number', value: l.topBid ? l.topBid.amount / 100 : 0 })), field('Buyer, if not the top bidder', input('buyer')))], 'Bring the hammer down', async (v) => { await api(`/lots/${l.n}/hammer`, 'POST', { hammer: toCents(v.hammer || 0), buyer: v.buyer }); await done() })],
    l.hammer != null && h('p', {}, `Hammer ${cash(l.hammer)} · buyer pays ${cash(l.invoice)} · ${l.buyer}`), l.stage === 'sold' && !l.buyer_paid && state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/lots/${l.n}/received`, 'POST', {}); await done() }) }, 'Buyer has paid')))
}

const screens = {
  lots: { label: 'Lots', async render(state) {
    const [rows, sellers] = await Promise.all([api('/lots'), api('/consignors')])
    const intake = () => { if (!sellers.length) return toast('Add a consignor first', true); const d = dialog('Book in an item', form([field('Consignor', select('consignorId', sellers.map((s) => [s.id, s.name]), sellers[0].id)), field('Item', input('title', { required: true })), field('Description and condition', h('textarea', { name: 'description', rows: 4 }))], 'Book in', async (v) => { const r = await api('/lots', 'POST', v); toast('Receipt ' + r.number); d.close(); await state.show() })) }
    return [head('Lots', h('a', { href: '/?catalogue', target: '_blank' }, 'Public catalogue'), h('button', { class: 'primary', onclick: intake }, 'Book in')), h('div', { class: 'tags' }, rows.map((l) => h('button', { class: 'tag ' + l.stage.replace(' ', '-'), onclick: guard(() => openLot(state, l)) }, h('b', {}, l.lot_no ? 'Lot ' + l.lot_no : '#' + l.n), h('span', {}, l.title), h('small', {}, l.hammer != null ? `hammer ${cash(l.hammer)}` : l.low ? `${cash(l.low)}–${cash(l.high)}` : 'no estimate'), h('div', { class: 'row' }, badge(l.stage, tone[l.stage]), l.bids > 0 && badge(l.bids === 1 ? '1 bid' : l.bids + ' bids', 'warn'))))), !rows.length && h('p', { class: 'muted' }, 'Book in your first item.')]
  } },
  sales: { label: 'Sales', async render(state) {
    const rows = await api('/sales')
    const boss = state.me.role === 'owner'
    return [head('Sales'), table(['Date', 'Sale', 'Lots', 'Sold', 'Hammer', ''], rows.map((s) => tr([s.date, s.title, s.lots, s.sold, cash(s.hammer), s.closed ? badge('closed', '') : boss && h('button', { onclick: guard(async () => { await api(`/sales/${s.id}/close`, 'POST', {}); await state.show() }) }, 'Close')])), 'No sales yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Title', input('title', { required: true })), field('Date', input('date', { type: 'date', required: true, min: today() })))], 'New sale', async (v) => { await api('/sales', 'POST', v); await state.show() }))]
  } },
  sellers: { label: 'Consignors', async render(state) {
    const rows = await api('/consignors')
    return [head('Consignors'), table(['Name', 'Commission', 'Lots', 'Due to them', ''], rows.map((c) => tr([c.name, c.rate + '%', c.lots.length, cash(c.due), h('span', { class: 'row' }, h('a', { href: '/?seller=' + c.token, target: '_blank' }, 'Statement'), state.me.role === 'owner' && c.due > 0 && h('button', { onclick: guard(async () => { if (!confirm(`Record payment of ${cash(c.due)} to ${c.name}?`)) return; await api(`/consignors/${c.id}/payout`, 'POST', {}); await state.show() }) }, 'Pay out'))])), 'No consignors.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Commission %', input('rate', { type: 'number', value: 15 })))], 'Add consignor', async (v) => { await api('/consignors', 'POST', { ...v, rate: Number(v.rate) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'House'), form([field('Name', input('house', { value: state.data.house, required: true })), field('Buyer’s premium %', input('premium', { type: 'number', value: state.data.premium })), field('Charge to seller per sold lot, in cents', input('photo', { type: 'number', value: state.data.photo })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function catalogue() {
  const c = await api('/public/catalogue')
  currency = c.currency
  const bid = (l) => () => { const d = dialog(`Bid on lot ${l.lot}`, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field(`Your bid, at least ${cash(l.minimum)}`, input('amount', { type: 'number', required: true, min: l.minimum / 100 })), h('p', { class: 'muted' }, `A buyer’s premium of ${c.premium}% is added to the hammer price.`)], 'Place bid', async (v) => { await api('/public/bid/' + l.n, 'POST', { ...v, amount: toCents(v.amount) }); d.close(); toast('Bid recorded'); await catalogue() })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, c.house), c.sales.map((s) => [h('h2', {}, `${s.title} · ${s.date}`), s.lots.map((l) => h('article', { class: 'card stack' }, h('b', {}, `${l.lot}. ${l.title}`), l.description && h('p', {}, l.description), h('p', {}, `Estimate ${cash(l.low)}–${cash(l.high)}${l.current ? ' · current bid ' + cash(l.current) : ''}`), h('button', { onclick: bid(l) }, 'Leave a bid')))]), !c.sales.length && h('p', {}, 'The next catalogue is on its way.')))
}
async function seller(token) {
  const s = await api('/public/seller/' + token)
  currency = s.currency
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, s.house), h('h1', {}, s.name), h('p', {}, `Commission ${s.rate}% · awaiting payment to you: ${cash(s.due)}`), table(['Receipt', 'Item', 'Status', 'Hammer', 'You receive'], s.lots.map((l) => tr([l.number, l.title, l.paidOut ? 'paid to you' : l.stage, l.hammer != null ? cash(l.hammer) : '—', l.net != null ? cash(l.net) : '—'])), 'No items yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Lotkeeper', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.house, ...s } } })
guard(() => (q.has('seller') ? seller(q.get('seller')) : q.has('catalogue') ? catalogue() : app.show()))()
