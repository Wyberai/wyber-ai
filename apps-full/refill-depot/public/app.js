import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { full: 'good', 'running low': 'warn', empty: 'bad' }
const bin = (g, level, ...more) => h('article', { class: 'card stack bin' }, h('div', { class: 'glass' }, h('i', { style: `--level:${level}%` })), h('h2', {}, g.name), h('small', {}, `${g.kind}${g.allergens !== 'none' ? ` · contains ${g.allergens}` : ''}`), badge(g.stage, tone[g.stage]), ...more)

async function binsPage() {
  const d = await api('/public/bins')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.shop), h('p', {}, `Bring a jar, pay by weight. Every ${d.rewardEvery}th fill of a jar earns ${money(d.reward, d.currency)}.`), h('div', { class: 'bins' }, d.goods.map((g) => bin(g, g.level, h('b', {}, `${money(g.per_kg, d.currency)} a kilo`), h('small', {}, `${money(Math.round(g.per_kg / 10), d.currency)} per 100 g`), g.best_before && h('small', {}, `best before ${g.best_before}`)))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Become a member', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token }))))
}
async function mePage(token) {
  const d = await api('/public/me/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.shop), h('h1', {}, d.name), h('div', { class: 'row' }, stat('Credit', money(d.credit, d.currency)), stat('Jars', d.jars.length), stat('Filled without packaging', `${(d.jars.reduce((s, j) => s + j.saved, 0) / 1000).toFixed(1)} kg`)), table(['Jar', 'Fills'], d.jars.map((j) => tr([j.code, j.fills])), 'Ask for a jar label at the counter.'), table(['Day', 'What', 'Total'], d.visits.map((v) => tr([v.day, v.what, money(v.total, d.currency)])), 'No visits yet.')))
}

const screens = {
  counter: { label: 'Scale', async render(state) {
    const d = await api('/counter')
    state.basket ??= []
    const sellable = d.goods.filter((g) => !g.expired && g.grams > 0)
    const what = select('goods', sellable.map((g) => [g.id, `${g.name}, ${money(g.per_kg, d.currency)}/kg`]), sellable[0]?.id)
    const who = input('member', { type: 'email', placeholder: 'member email, optional', value: state.member ?? '' })
    const how = select('method', ['card', 'cash', 'account'].map((m) => [m, m]), 'card')
    const names = Object.fromEntries(d.goods.map((g) => [g.id, g.name]))
    const pay = guard(async () => { const r = await api('/sales', 'POST', { lines: state.basket, method: how.value, member: who.value }); state.basket = []; state.member = ''; await state.show(); toast(`Take ${money(r.due, d.currency)}${r.used ? ` (${money(r.used, d.currency)} credit used)` : ''}`) })
    return [head('Scale', h('a', { href: '/?bins', target: '_blank' }, 'Public page')), h('div', { class: 'card stack' }, form([h('div', { class: 'row' }, field('What', what), field('Jar label', input('jar', { placeholder: 'e.g. J104' })), field('Empty g (new jar)', input('tare', { type: 'number' })), field('Full g', input('gross', { type: 'number', required: true })))], 'Add to basket', async (v) => { const known = d.jars.find((j) => j.code === v.jar.trim().toUpperCase()); state.basket.push({ goods: what.value, jar: v.jar, gross: Number(v.gross), tare: v.tare === '' ? (known || v.jar ? undefined : 0) : Number(v.tare) }); state.member = who.value; await state.show() }), table(['Item', 'Jar', 'Full g', ''], state.basket.map((l, i) => tr([names[l.goods], l.jar, l.gross, h('button', { onclick: async () => { state.basket.splice(i, 1); await state.show() } }, 'Remove')])), 'Nothing on the scale.'), state.basket.length > 0 && h('div', { class: 'row' }, field('Member', who), field('Paying by', how), h('button', { class: 'primary', onclick: pay }, 'Take payment'))), h('h2', {}, 'Today'), table(['At', 'What', 'Member', 'Total', ''], d.sales.map((s) => tr([s.at.slice(11, 16), s.lines.map((l) => `${l.net} g ${l.name}`).join(', '), s.member_name ?? '', money(s.total, d.currency), s.voided ? badge('voided', 'bad') : h('button', { onclick: guard(async () => { if (confirm('Void this sale?')) { await api(`/sales/${s.id}/void`, 'POST', {}); await state.show() } }) }, 'Void')])), 'No sales yet.')]
  } },
  bins: { label: 'Bins', async render(state) {
    const d = await api('/counter')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const take = (g) => () => { const x = dialog(`Delivery: ${g.name}`, form([h('div', { class: 'row' }, field('Grams', input('grams', { type: 'number', required: true })), field('Batch', input('batch', { required: true })), field('Best before', input('best_before', { type: 'date' }))), field('Supplier', input('supplier', { required: true }))], 'Fill the bin', async (v) => { await post('/intake', { ...v, goods: g.id, grams: Number(v.grams) }); x.close() })) }
    return [head('Bins'), h('div', { class: 'bins' }, d.goods.map((g) => bin(g, Math.round((g.grams / g.capacity) * 100), h('small', {}, `${g.grams} of ${g.capacity} g`), g.batch && h('small', {}, `batch ${g.batch}${g.best_before ? `, ${g.best_before}` : ''}`), g.expired && badge('past its date', 'bad'), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: take(g) }, 'Delivery'), g.grams > 0 && h('button', { onclick: guard(async () => { if (confirm('Clear the bin and write off what is left?')) await post(`/goods/${g.id}/empty`) }) }, 'Clear'))))), h('h2', {}, 'Deliveries'), table(['Day', 'What', 'Grams', 'Batch', 'Supplier'], d.intake.map((i) => tr([i.day, i.name, i.grams, i.batch, i.supplier])), 'None yet.'), h('div', { class: 'card' }, form([field('Batch to trace', input('batch', { required: true }))], 'Who bought it?', async (v) => { const r = await api('/recall?batch=' + encodeURIComponent(v.batch)); dialog(`Batch ${v.batch}`, table(['Day', 'Member'], r.sales.map((s) => tr([s.day, s.member ?? 'not a member'])), 'No sales from that batch.')) })), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Item', input('name', { required: true })), field('Kind', select('kind', ['Dry', 'Liquid', 'Household'].map((k) => [k, k]), 'Dry')), field('Price a kilo', input('price', { type: 'number', step: '0.01', required: true })), field('Bin size g', input('capacity', { type: 'number', value: 10000 })), field('Allergens', input('allergens')))], 'Add or update item', (v) => post('/goods', { ...v, per_kg: toCents(v.price), capacity: Number(v.capacity) })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Reward every N fills (0 off)', input('rewardEvery', { type: 'number', value: s.rewardEvery })), field('Reward, cents', input('reward', { type: 'number', value: s.reward })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Refill Depot', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('bins') ? binsPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
