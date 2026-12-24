import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const STYLES = ['red', 'white', 'rose', 'orange', 'sparkling']
const tone = { stocked: 'good', allocated: 'warn', 'last case': 'warn', gone: 'bad' }
const bottle = (style, i) => h('div', { class: 'glass ' + style, style: `--i:${i}` }, h('i'))
const basket = (wines, currency) => wines.map((w) => [w, input(w.id, { type: 'number', min: 0, value: 0, disabled: w.stage === 'gone' })])
const picked = (inputs) => Object.fromEntries(inputs.filter(([, b]) => Number(b.value) > 0).map(([w, b]) => [w.id, Number(b.value)]))
const wineCard = (w, currency, i, box) => h('article', { class: 'card stack' }, bottle(w.style, i), h('small', {}, `${w.style} · ${w.grape}`), h('h2', {}, `${w.name} ${w.vintage}`), h('small', {}, w.grower), h('blockquote', {}, w.note, h('cite', {}, `${w.pourer}, pouring`)), w.goes_with && h('small', {}, `With ${w.goes_with}`), h('div', { class: 'row' }, h('b', {}, money(w.price, currency)), badge(w.stage, tone[w.stage])), box && field('Bottles', box))

async function listPage() {
  const d = await api('/public/wines')
  const open = d.wines.filter((w) => !w.allocation)
  const inputs = basket(open, d.currency)
  const join = () => { const x = dialog('Join the monthly pick', form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Date of birth', input('born', { type: 'date', required: true }))), h('div', { class: 'row' }, field('Bottles a month', input('bottles', { type: 'number', value: 3, min: 2, max: 6 })), field('I like', select('style', [['any', 'anything'], ...STYLES.map((s) => [s, s])], 'any')))], 'Join', async (v) => { const r = await api('/public/join', 'POST', { ...v, bottles: Number(v.bottles) }); x.close(); location.search = '?me=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.shop), h('p', {}, `Chosen by the person pouring. ${d.caseOff}% off twelve or more.`), h('button', { onclick: join }, 'Join the monthly pick'), form([h('div', { class: 'cellar' }, inputs.map(([w, box], i) => wineCard(w, d.currency, i, box))), h('div', { class: 'card stack' }, h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Date of birth', input('born', { type: 'date', required: true }))), h('small', {}, `${d.legalAge} or over. Photo ID is checked at collection.`))], 'Order to collect', async (v) => { const r = await api('/public/order', 'POST', { ...v, lines: picked(inputs) }); location.search = '?order=' + r.token })))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const inputs = basket(d.wines, d.currency)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.shop), h('h1', {}, d.name), h('div', { class: 'row' }, badge(`${d.bottles} bottles a month, ${d.style} · ${d.state}`, d.state === 'active' ? 'good' : 'warn'), h('button', { onclick: guard(() => send({ action: d.state === 'active' ? 'pause' : 'resume' })) }, d.state === 'active' ? 'Pause' : 'Resume')), d.wines.length > 0 && h('h2', {}, 'Your allocation'), d.wines.length > 0 && form([h('div', { class: 'cellar' }, inputs.map(([w, box], i) => wineCard(w, d.currency, i, box)))], 'Reserve', async () => { await send({ action: 'order', lines: picked(inputs) }); toast('Reserved') }), h('h2', {}, 'Your orders'), table(['Ref', 'Day', 'Bottles', 'Total', 'State'], d.orders.map((o) => tr([o.ref, o.at, o.lines.map((l) => `${l.qty} × ${l.name}`).join(', '), money(o.total, d.currency), badge(o.state)])), 'Nothing yet.')))
}
async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), badge(o.state, o.state === 'cancelled' ? 'bad' : 'good'), o.lines.map((l) => h('p', {}, `${l.qty} × ${l.name}`)), h('b', {}, money(o.total, o.currency)), h('small', {}, 'Bring photo ID.')))
}

const screens = {
  orders: { label: 'Orders', async render(state) {
    const d = await api('/cellar')
    const move = async (o, body) => { await api(`/orders/${o.id}/move`, 'POST', body); await state.show() }
    return [head('Orders', h('a', { href: '/?wines', target: '_blank' }, 'Wine list'), state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/club', 'POST', {}); await state.show(); toast(`${r.made} club order(s)${r.missed ? `, ${r.missed} short of stock` : ''}`) }) }, 'Run monthly pick')), table(['Ref', 'Who', 'Bottles', 'Total', 'State', ''], d.orders.map((o) => tr([o.ref, o.name, o.lines.map((l) => `${l.qty} × ${l.name}`).join(', '), money(o.total, d.currency), badge(o.kind === 'club' ? `club, ${o.state}` : o.state, o.state === 'collected' ? 'good' : 'warn'), h('div', { class: 'row' }, o.state === 'to pack' && h('button', { class: 'primary', onclick: guard(() => move(o, { to: 'ready' })) }, 'Packed'), o.state === 'ready' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Have you seen photo ID for ${o.name}?`)) await move(o, { to: 'collected', idSeen: true }) }) }, 'Hand over'), ['to pack', 'ready'].includes(o.state) && h('button', { onclick: guard(() => move(o, { to: 'cancelled' })) }, 'Cancel'))])), 'No orders yet.'), h('h2', {}, 'Members'), table(['Name', 'Email', 'Bottles', 'Style', 'State'], d.members.map((m) => tr([m.name, m.email, m.bottles, m.style, m.state])), 'No members yet.')]
  } },
  cellar: { label: 'Cellar', async render(state) {
    const d = await api('/cellar')
    return [head('Cellar'), table(['Wine', 'Vintage', 'Style', 'Price', 'Bottles', 'Per member'], d.wines.map((w) => tr([w.name, w.vintage, w.style, money(w.price, d.currency), badge(String(w.stock), tone[w.stage]), w.allocation || ''])), 'No wines yet.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Wine', input('name', { required: true })), field('Grower', input('grower', { required: true })), field('Vintage', input('vintage', { type: 'number', value: Number(d.today.slice(0, 4)) - 2 }))), h('div', { class: 'row' }, field('Style', select('style', STYLES.map((s) => [s, s]), 'red')), field('Grape', input('grape', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Bottles in', input('stock', { type: 'number', value: 24 })), field('Per member (0 = open)', input('allocation', { type: 'number', value: 0 }))), field("Pourer's note", input('note', { required: true })), h('div', { class: 'row' }, field('Poured by', input('pourer', { required: true })), field('Goes with', input('goes_with')))], 'Add or restock', async (v) => { await api('/wines', 'POST', { ...v, vintage: Number(v.vintage), price: toCents(v.price), stock: Number(v.stock), allocation: Number(v.allocation) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Legal age', input('legalAge', { type: 'number', value: s.legalAge })), field('Case discount, %', input('caseOff', { type: 'number', value: s.caseOff })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Cellar Door', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('wines') ? listPage() : q.has('me') ? mePage(q.get('me')) : q.has('order') ? orderPage(q.get('order')) : app.show()))()
