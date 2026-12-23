import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { listed: 'good', reserved: 'warn', 'to test': '', repair: 'bad' }
const plate = (kg, grade, i) => h('div', { class: 'plate g' + grade, style: `--i:${i};--size:${Math.round(56 + Math.min(1, kg / 120) * 56)}px` }, h('b', {}, kg), h('small', {}, 'kg'))

async function stockPage(cat = 'all') {
  const s = await api('/public/stock')
  const reserve = (x) => () => { const d = dialog(`Reserve ${x.name}`, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], `Hold for ${s.holdDays} days`, async (v) => { const r = await api('/public/reserve', 'POST', { ...v, item: x.id }); d.close(); toast(`${r.serial} held until ${r.until}`); await stockPage(cat) })) }
  const items = s.items.filter((x) => cat === 'all' || x.category === cat)
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.shop), h('p', {}, `Every piece tested and graded. ${s.warrantyDays} day warranty.`), h('div', { class: 'row' }, ['all', 'weights', 'machines', 'racks'].map((c) => h('button', { class: c === cat ? 'primary' : '', onclick: guard(() => stockPage(c)) }, c))), h('div', { class: 'floor' }, items.map((x, i) => h('article', { class: 'card stack' }, plate(x.kg, x.grade, i), h('b', {}, x.name), h('small', {}, `${x.serial} · grade ${x.grade} · tested ${x.tested}`), x.note && h('small', {}, x.note), h('div', { class: 'row' }, h('b', {}, money(x.price, s.currency)), x.state === 'listed' ? h('button', { class: 'primary', onclick: reserve(x) }, 'Reserve') : badge('reserved', 'warn')))), !items.length && h('p', {}, 'Nothing in this section today.'))))
}
async function warrantyPage(token, given) {
  const w = given ?? await api('/public/warranty/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, w.shop), h('h1', {}, w.serial), h('b', {}, `${w.name}, grade ${w.grade}`), badge(w.covered ? `covered until ${w.until}` : `ended ${w.until}`, w.covered ? 'good' : 'bad'), h('p', {}, `Passed on ${w.tested}:`), h('ul', {}, w.checks.map((c) => h('li', {}, c))), w.claims.map((c) => h('p', {}, `${c.opened}: ${c.what} `, badge(c.outcome ?? 'open', c.outcome ? '' : 'warn'))), w.covered && !w.claims.some((c) => !c.outcome) && form([field('Something wrong? Tell us', h('textarea', { name: 'what', rows: 3, required: true }))], 'Open a claim', async (v) => warrantyPage(token, await api('/public/warranty/' + token, 'POST', v)))))
}

const screens = {
  floor: { label: 'Floor', async render(state) {
    const d = await api('/floor')
    const post = async (x, what, body = {}) => { const r = await api(`/items/${x.id}/${what}`, 'POST', body); await state.show(); return r }
    const testing = (x) => () => { const dlg = dialog(`Test ${x.serial} ${x.name}`, form([...d.checks[x.category].map((c, i) => h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'c' + i }), c)), h('div', { class: 'row' }, field('Grade', select('grade', [['A', 'A, like new'], ['B', 'B, light wear'], ['C', 'C, well used']], 'B')), field('Price', input('price', { type: 'number', step: '0.01' }))), field('Note', input('note'))], 'Record test', async (v) => { const r = await post(x, 'test', { passed: d.checks[x.category].filter((_, i) => v['c' + i]), grade: v.grade, price: v.price ? toCents(v.price) : undefined, note: v.note }); dlg.close(); toast(r.state === 'listed' ? 'Listed' : 'To repair', r.state === 'listed' ? '' : 'bad') })) }
    const selling = (x) => () => { const dlg = dialog(`Sell ${x.serial}`, form([h('div', { class: 'row' }, field('Buyer', input('name', { value: x.hold_name ?? '', required: true })), field('Email', input('email', { type: 'email', value: x.hold_email ?? '', required: true })))], `Sold for ${money(x.price, d.currency)}`, async (v) => { await post(x, 'sell', v); dlg.close() })) }
    const add = () => { const dlg = dialog('Take in', form([field('What is it', input('name', { required: true })), h('div', { class: 'row' }, field('Section', select('category', [['weights', 'Weights'], ['machines', 'Machines'], ['racks', 'Racks']], 'weights')), field('Weight, kg', input('kg', { type: 'number', step: '0.5', required: true }))), h('div', { class: 'row' }, field('Paid', input('cost', { type: 'number', step: '0.01', required: true })), field('From', input('source', { required: true })))], 'Log it', async (v) => { const r = await api('/items', 'POST', { ...v, kg: Number(v.kg), cost: toCents(v.cost) }); dlg.close(); toast(r.serial); await state.show() })) }
    return [head('Floor', h('a', { href: '/?stock', target: '_blank' }, 'Shop page'), h('button', { class: 'primary', onclick: add }, 'Take in')), table(['Serial', 'Item', 'kg', 'State', 'Price', ''], d.items.map((x) => tr([x.serial, x.name, x.kg, h('div', {}, badge(x.state, tone[x.state]), x.hold_name && h('small', {}, ` ${x.hold_name} to ${x.hold_until}`), x.state === 'repair' && h('small', {}, ' ' + x.note)), x.price ? money(x.price, d.currency) : '', h('div', { class: 'row' }, ['to test', 'repair'].includes(x.state) && h('button', { class: 'primary', onclick: testing(x) }, 'Test'), ['listed', 'reserved'].includes(x.state) && h('button', { class: 'primary', onclick: selling(x) }, 'Sell'), x.state === 'reserved' && h('button', { onclick: guard(() => post(x, 'release')) }, 'Release'))])), 'Nothing on the floor.'), h('h2', {}, 'Claims'), table(['Serial', 'Problem', 'Opened', ''], d.claims.map((c) => tr([c.serial, c.what, c.opened, c.outcome ? badge(c.outcome) : state.me.role === 'owner' ? h('div', { class: 'row' }, ['repaired', 'replaced', 'refunded', 'not covered'].map((o) => h('button', { onclick: guard(async () => { await api('/claims/' + c.id, 'POST', { outcome: o }); await state.show() }) }, o))) : badge('open', 'warn')])), 'No claims.'), h('h2', {}, 'Sold lately'), table(['Serial', 'Item', 'Buyer', 'Day', 'Warranty'], d.sold.map((x) => tr([x.serial, x.name, x.buyer, x.sold, h('a', { href: '/?warranty=' + x.token, target: '_blank' }, 'open')])), 'No sales yet.')]
  } },
  money: { label: 'Money', owner: true, async render() {
    const [m, d] = [await api('/money'), await api('/floor')]
    return [head('Last 30 days'), h('div', { class: 'stats' }, stat('Sold', m.sold), stat('Takings', money(m.takings, d.currency)), stat('Margin', money(m.margin, d.currency)), stat('Tied up in stock', money(m.stock, d.currency))), bars('Margin by source, cents', m.sources)]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Hold for, days', input('holdDays', { type: 'number', value: s.holdDays })), field('Warranty, days', input('warrantyDays', { type: 'number', value: s.warrantyDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Gymkit', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('stock') ? stockPage() : q.has('warranty') ? warrantyPage(q.get('warranty')) : app.show()))()
