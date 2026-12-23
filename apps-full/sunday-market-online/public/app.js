import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'taking orders': 'good', low: 'warn', closed: 'bad', ordered: 'warn', packed: 'good', short: 'bad', collected: 'good', cancelled: 'bad' }
const awning = () => h('div', { class: 'awning' }, h('i'), h('div', {}, ['🥕', '🍞', '🍯', '🥬', '🧀'].map((e, i) => h('span', { style: `--i:${i}` }, e))))

async function marketPage() {
  const d = await api('/public/market')
  const basket = []
  const sum = h('b', {}, money(0, d.currency))
  const add = () => sum.replaceChildren(money(basket.reduce((n, [g, b]) => n + g.price * Number(b.value || 0), 0), d.currency))
  swap(root, h('div', { class: 'page stack' }, awning(), h('h1', {}, d.name), h('p', {}, `Stalls you can order from midweek. For market day ${d.market}; orders close ${d.closes}.`), d.stalls.map((s) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, s.name), badge(s.stage, tone[s.stage])), h('small', {}, s.about), h('div', { class: 'goods' }, s.goods.map((g) => { const b = input(g.id, { type: 'number', min: 0, max: g.left, value: 0, disabled: !g.left }); b.addEventListener('input', add); basket.push([g, b]); return h('div', { class: 'stack good' }, h('b', {}, g.name), h('small', {}, `${money(g.price, d.currency)} a ${g.unit} · ${g.left ? `${g.left} left` : 'sold out'}`), field('How many', b)) })))), h('div', { class: 'card stack' }, h('div', { class: 'row' }, h('span', {}, 'Basket'), sum), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Order, pay at collection', async (v) => { const r = await api('/public/order', 'POST', { name: v.name, email: v.email, items: Object.fromEntries(basket.filter(([, b]) => Number(b.value) > 0).map(([g, b]) => [g.id, Number(b.value)])) }); location.search = '?order=' + r.token }))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, awning(), h('div', { class: 'card stack' }, h('p', {}, o.market_name), h('h1', {}, o.ref), badge(o.state, tone[o.state]), h('b', {}, `Collect at the tent on ${o.market}`), table(['Stall', 'Item', 'Qty', 'Price', ''], o.lines.map((l) => tr([l.stall, l.name, l.qty, money(l.price * l.qty, o.currency), l.state === 'short' ? badge('not available', 'bad') : ''])), ''), h('p', {}, `To pay ${money(o.total, o.currency)}`), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel the order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}
async function stallPage(token, given) {
  const s = given ?? await api('/public/stall/' + token)
  const send = async (body) => stallPage(token, await api('/public/stall/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, s.market_name), h('h1', {}, s.name), h('div', { class: 'row' }, badge(s.away ? `away ${s.market}` : `selling for ${s.market}`, s.away ? 'bad' : 'good'), h('button', { onclick: guard(() => send({ action: 'away', on: !s.away })) }, s.away ? 'We will be there' : 'We will miss this one'), h('b', {}, `Owed to you ${money(s.owed, s.currency)}`)), h('div', { class: 'card' }, h('h2', {}, 'To pack'), table(['Day', 'Order', 'Item', 'Qty', ''], s.to_pack.map((l) => tr([l.market, `${l.ref} ${l.customer}`, l.name, l.qty, l.state === 'ordered' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => send({ action: 'packed', line: l.id })) }, 'Packed'), h('button', { onclick: guard(async () => { if (confirm('Tell the customer you cannot supply it?')) await send({ action: 'short', line: l.id }) }) }, 'Short')) : badge(l.state, tone[l.state])])), 'Nothing ordered yet.')), h('div', { class: 'card stack' }, h('h2', {}, 'What you sell'), table(['Item', 'Price', 'A week'], s.goods.map((g) => tr([`${g.name}${g.off ? ' (off)' : ''}`, `${money(g.price, s.currency)} a ${g.unit}`, g.weekly])), 'Nothing listed.'), form([h('div', { class: 'row' }, field('Item', input('name', { required: true })), field('Sold by the', input('unit', { value: 'each' })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('How many a week', input('weekly', { type: 'number', value: 20 })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Off'))], 'Save item', (v) => send({ action: 'good', name: v.name, unit: v.unit, price: toCents(v.price), weekly: Number(v.weekly), off: !!v.off })))))
}

const screens = {
  tent: { label: 'Tent', async render(state) {
    const d = await api('/tent')
    const post = async (path) => { await api(path, 'POST', {}); await state.show() }
    return [head('Collection tent', h('a', { href: '/?market', target: '_blank' }, 'Market page')), h('div', { class: 'goods' }, d.orders.map((o) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, o.ref), h('small', {}, o.market)), h('b', {}, o.name), o.lines.map((l) => h('div', { class: 'row' }, h('small', {}, `${l.qty} × ${l.name}, ${l.stall_name}`), badge(l.state, tone[l.state]))), h('b', {}, money(o.total, d.currency)), o.market === d.today && h('button', { class: 'primary', onclick: guard(() => post(`/orders/${o.id}/collect`)) }, 'Collected and paid'))), !d.orders.length && h('p', { class: 'muted' }, 'No orders waiting.'))]
  } },
  stalls: { label: 'Stalls', owner: true, async render(state) {
    const d = await api('/tent')
    return [head('Stalls'), table(['Stall', 'Email', 'This week', 'Their page'], d.stalls.map((s) => tr([s.name, s.email, badge(s.stage, tone[s.stage]), h('a', { href: '/?stall=' + s.token, target: '_blank' }, 'Open')])), 'No stalls.'), h('h2', {}, 'To settle'), table(['Stall', 'Sales', 'Commission', 'Pay them', ''], d.settlement.map((x) => tr([x.name, money(x.sales, d.currency), money(x.commission, d.currency), money(x.payable, d.currency), h('button', { onclick: guard(async () => { if (!confirm(`Mark ${money(x.payable, d.currency)} paid to ${x.name}?`)) return; await api(`/stalls/${x.id}/settle`, 'POST', {}); await state.show() }) }, 'Paid')])), 'Nothing to settle.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Stall', input('name', { required: true })), field('About', input('about', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add or update stall', async (v) => { await api('/stalls', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Market'), form([field('Name', input('market', { value: s.market, required: true })), h('div', { class: 'row' }, field('Market weekday (0 Sunday)', input('marketDay', { value: s.marketDay })), field('Close days before', input('closeDaysBefore', { type: 'number', value: s.closeDaysBefore })), field('At', input('closeTime', { type: 'time', value: s.closeTime })), field('Commission %', input('commission', { type: 'number', value: s.commission })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Sunday Market Online', screens, load: async () => { const s = await api('/settings'); return { title: s.market, ...s } } })
guard(() => (q.has('market') ? marketPage() : q.has('order') ? orderPage(q.get('order')) : q.has('stall') ? stallPage(q.get('stall')) : app.show()))()
