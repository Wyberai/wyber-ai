import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { in: 'good', 'next week': 'warn', hanging: 'warn', recalled: 'bad', ordered: 'warn', packed: 'good', collected: 'good', cancelled: 'bad' }
const field_ = () => h('div', { class: 'meadow' }, h('b', {}, '☀️'), h('span', {}, '🐄'), h('span', {}, '🐑'), h('i'))

async function counterPage() {
  const d = await api('/public/counter')
  const boxes = []
  const cards = d.batches.map((b) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, b.animal), badge(b.stage, tone[b.stage])), h('small', {}, `${b.farm} · batch ${b.code} · ready ${b.ready} · use by ${b.use_by}`), h('p', {}, b.story), h('div', { class: 'cuts' }, b.cuts.map((c) => { const box = input(c.id, { type: 'number', min: 0, max: c.left, value: 0, disabled: !c.left }); boxes.push([c, box]); return h('div', { class: 'stack cut' }, h('b', {}, c.name), h('small', {}, `about ${c.grams} g · ${money(c.per_kilo, d.currency)} a kilo`), h('small', {}, c.left ? `about ${money(c.about, d.currency)}, ${c.left} left` : 'all taken'), field('Packs', box)) }))))
  swap(root, h('div', { class: 'page stack' }, field_(), h('h1', {}, d.shop), h('p', {}, 'Meat and dairy with a name on it.'), cards, d.batches.length ? h('div', { class: 'card' }, h('small', {}, 'You pay at collection for the real weight.'), form([h('div', { class: 'row' }, field('Collect on', select('collect', d.days.map((x) => [x, x]), d.days[0])), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Order', async (v) => { const r = await api('/public/order', 'POST', { collect: v.collect, name: v.name, email: v.email, items: Object.fromEntries(boxes.filter(([, x]) => Number(x.value) > 0).map(([c, x]) => [c.id, Number(x.value)])) }); location.search = '?order=' + r.token })) : h('p', {}, 'Nothing hanging just now.')))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  swap(root, h('div', { class: 'page stack' }, field_(), h('div', { class: 'card stack' }, h('p', {}, o.shop), h('h1', {}, o.ref), badge(o.state, tone[o.state]), h('b', {}, `Collect ${o.collect}`), o.lines.some((l) => l.recalled) && h('p', { class: 'recall' }, `Do not eat. ${o.lines.find((l) => l.recalled).recalled}`), table(['Cut', 'Packs', 'Weight', 'From'], o.lines.map((l) => tr([l.name, l.qty, l.weighed ? `${l.weighed} g` : `about ${l.grams * l.qty} g`, `${l.animal}, ${l.farm} (${l.code}), use by ${l.use_by}`])), ''), h('p', {}, o.total ? `By weight: ${money(o.total, o.currency)}` : `About ${money(o.estimate, o.currency)}`), o.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel the order?')) await orderPage(token, await api(`/public/order/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  pack: { label: 'Orders', async render(state) {
    const d = await api('/shop')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const weigh = (o) => () => { const boxes = o.lines.map((l) => [l, input(l.id, { type: 'number', required: true, value: l.grams * l.qty })]); const x = dialog(`Weigh ${o.ref}`, form(boxes.map(([l, b]) => field(`${l.name} × ${l.qty}, batch ${l.code} (grams)`, b)), 'Pack', async () => { await post(`/orders/${o.id}/weigh`, { weights: Object.fromEntries(boxes.map(([l, b]) => [l.id, Number(b.value)])) }); x.close() })) }
    return [head('Orders', h('a', { href: '/?counter', target: '_blank' }, 'Shop page')), h('div', { class: 'orders' }, d.orders.map((o) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, o.ref), badge(o.state, tone[o.state])), h('b', {}, `${o.name} · collect ${o.collect}`), o.lines.map((l) => h('small', { class: l.recalled ? 'recall' : '' }, `${l.qty} × ${l.name} (${l.code})${l.recalled ? ' RECALLED' : ''}${l.weighed ? `, ${l.weighed} g` : ''}`)), h('b', {}, money(o.total ?? o.estimate, d.currency)), h('div', { class: 'row' }, o.state === 'ordered' && [h('button', { class: 'primary', onclick: weigh(o) }, 'Weigh'), h('button', { onclick: guard(async () => { if (confirm('Cancel?')) await post(`/orders/${o.id}/cancel`) }) }, 'Cancel')], o.state === 'packed' && h('button', { class: 'primary', onclick: guard(() => post(`/orders/${o.id}/collect`)) }, 'Collected and paid')))), !d.orders.length && h('p', { class: 'muted' }, 'No orders.'))]
  } },
  batches: { label: 'Batches', async render(state) {
    const d = await api('/shop')
    const post = async (path, body) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const cut = (b) => () => { const x = dialog(`Cut for ${b.code}`, form([h('div', { class: 'row' }, field('Cut', input('name', { required: true })), field('Grams a pack', input('grams', { type: 'number', value: 500 }))), h('div', { class: 'row' }, field('Price a kilo', input('per_kilo', { type: 'number', step: '0.01', required: true })), field('Packs', input('packs', { type: 'number', value: 10 })))], 'Save', async (v) => { await post(`/batches/${b.id}/cuts`, { name: v.name, grams: Number(v.grams), per_kilo: toCents(v.per_kilo), packs: Number(v.packs) }); x.close() })) }
    const recall = (b) => () => { const x = dialog(`Recall ${b.code}`, form([field('Why? Everyone with this batch is told', input('why', { required: true }))], 'Recall', async (v) => { const r = await post(`/batches/${b.id}/recall`, v); x.close(); toast(`${r.told} customer(s) told`) })) }
    return [head('Batches'), d.batches.map((b) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${b.code} ${b.animal}`), badge(b.stage, tone[b.stage]), h('small', {}, `${b.farm} · ${b.ready} to ${b.use_by}`), !b.recalled && h('button', { onclick: cut(b) }, 'Add or change cut'), !b.recalled && state.me.role === 'owner' && h('button', { onclick: recall(b) }, 'Recall')), b.recalled && h('p', { class: 'recall' }, b.recalled), table(['Cut', 'Pack', 'A kilo', 'Packs', 'Sold'], b.cuts.map((c) => tr([c.name, `${c.grams} g`, money(c.per_kilo, d.currency), c.packs, c.sold])), 'No cuts yet.'))), h('div', { class: 'card' }, h('h2', {}, 'New batch'), form([h('div', { class: 'row' }, field('Code', input('code', { required: true })), field('Animal or herd', input('animal', { required: true })), field('Farm', input('farm', { required: true }))), h('div', { class: 'row' }, field('Ready', input('ready', { type: 'date', required: true })), field('Use by', input('use_by', { type: 'date', required: true })), field('About it', input('story')))], 'Add batch', (v) => post('/batches', v)))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Collection weekdays (0 Sunday)', input('openDays', { value: s.openDays })), field('Order ahead, days', input('weekAhead', { type: 'number', value: s.weekAhead })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Mapleside Farm Shop', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('counter') ? counterPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
