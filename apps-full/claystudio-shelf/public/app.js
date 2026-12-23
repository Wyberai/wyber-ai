import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { available: 'good', reserved: 'warn', sold: 'bad', withdrawn: 'bad', holding: 'good', queued: 'warn', asked: 'warn', accepted: 'good', declined: 'bad' }
const wheel = () => h('div', { class: 'wheel' }, h('b'), h('i'))
const pot = (colour) => h('div', { class: 'vessel', style: `--glaze:${colour}` })
const pieceCard = (p, currency, ...more) => h('article', { class: 'card stack' }, pot(p.colour), h('div', { class: 'row' }, h('h2', {}, p.name), badge(p.stage, tone[p.stage])), h('small', {}, `${p.no} · ${p.maker}`), h('small', {}, `${p.clay}, ${p.glaze}, ${p.size}`), h('small', {}, p.food_safe ? 'Food safe' : 'Decorative only'), h('b', {}, money(p.price, currency)), ...more)

async function shelfPage() {
  const d = await api('/public/shelf')
  const ask = (p) => () => { const x = dialog(p.name, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], p.stage === 'reserved' ? 'Join the queue' : 'Hold it for me', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, piece: p.id }); x.close(); location.search = '?hold=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, wheel(), h('h1', {}, d.studio), h('p', {}, `Studio pottery, one of each. A hold lasts ${d.holdHours} hours.`), h('div', { class: 'shelf' }, d.pieces.map((p) => pieceCard(p, d.currency, p.stage !== 'sold' && h('button', { class: 'primary', onclick: ask(p) }, p.stage === 'reserved' ? `Queue (${p.queue} waiting)` : 'Reserve')))), h('div', { class: 'card' }, h('h2', {}, 'Commission a piece'), form([field('Maker', select('maker', d.makers.map((m) => [m.id, `${m.name}: ${m.about}`]), d.makers[0]?.id)), field('What would you like?', input('brief', { required: true })), h('div', { class: 'row' }, field('Budget', input('budget', { type: 'number', step: '0.01', required: true })), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Ask', async (v) => { await api('/public/commission', 'POST', { ...v, budget: toCents(v.budget) }); toast('Sent to the maker') }))))
}
async function holdPage(token, given) {
  const d = given ?? await api('/public/hold/' + token)
  swap(root, h('div', { class: 'page stack' }, wheel(), h('p', {}, d.studio), badge(d.state, tone[d.state]), d.state === 'holding' && h('p', {}, `Yours until ${new Date(d.until).toLocaleString()}. Collect and pay at the studio.`), d.state === 'queued' && h('p', {}, 'We will write if it comes free.'), pieceCard(d.piece, d.currency), ['holding', 'queued'].includes(d.state) && h('button', { onclick: guard(async () => { if (confirm('Let it go?')) await holdPage(token, await api(`/public/hold/${token}/release`, 'POST', {})) }) }, 'Let it go')))
}

const screens = {
  shelf: { label: 'Shelf', async render(state) {
    const d = await api('/shelf')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const sold = (p) => () => { const n = input('price', { type: 'number', step: '0.01', value: (p.price / 100).toFixed(2) }); const x = dialog(`Sell ${p.name}`, form([field('Price taken', n)], 'Sold', async () => { await post(`/pieces/${p.id}/sell`, { price: toCents(n.value) }); x.close() })) }
    return [head('Shelf', h('a', { href: '/?shelf', target: '_blank' }, 'Public page')), stat('Sold this month', money(d.takings, d.currency)), h('div', { class: 'shelf' }, d.pieces.map((p) => pieceCard(p, d.currency, p.holds.map((q) => h('small', {}, `${q.state === 'holding' ? 'Held by' : 'Next:'} ${q.name}`)), ['available', 'reserved'].includes(p.stage) && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: sold(p) }, 'Sold'), h('button', { onclick: guard(async () => { if (confirm('Take it off the shelf?')) await post(`/pieces/${p.id}/withdraw`) }) }, 'Withdraw'))))), d.makers.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'New piece'), form([h('div', { class: 'row' }, field('Maker', select('maker', d.makers.map((m) => [m.id, m.name]), d.makers[0].id)), field('Name', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true }))), h('div', { class: 'row' }, field('Clay', input('clay', { value: 'Stoneware' })), field('Glaze', input('glaze', { required: true })), field('Size', input('size', { required: true })), field('Colour', input('colour', { type: 'color', value: '#8fb7a0' })), h('label', { class: 'row' }, input('food_safe', { type: 'checkbox' }), 'Food safe'))], 'Put on the shelf', (v) => post('/pieces', { ...v, price: toCents(v.price), food_safe: !!v.food_safe })))]
  } },
  makers: { label: 'Makers', async render(state) {
    const d = await api('/shelf')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const owner = state.me.role === 'owner'
    return [head('Makers'), table(['Maker', 'On the shelf', 'Share', 'Owed', ''], d.makers.map((m) => tr([m.name, m.on_shelf, `${m.share}%`, money(m.owed, d.currency), owner && m.owed > 0 ? h('button', { class: 'primary', onclick: guard(() => post(`/makers/${m.id}/paid`)) }, 'Paid them') : ''])), 'No makers yet.'), owner && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('About', input('about', { required: true })), field('Maker share %', input('share', { type: 'number', value: 65 })))], 'Save maker', (v) => post('/makers', { ...v, share: Number(v.share) }))), h('h2', {}, 'Commissions'), table(['Maker', 'From', 'Wanted', 'Budget', 'State', ''], d.commissions.map((c) => tr([c.maker_name, `${c.name} (${c.email})`, c.brief, money(c.budget, d.currency), badge(c.state, tone[c.state]), c.state === 'asked' ? h('button', { onclick: () => { const x = dialog('Reply', form([field('Message to them', input('reply', { required: true })), h('label', { class: 'row' }, input('yes', { type: 'checkbox', checked: true }), 'Accept it')], 'Send', async (v) => { await post(`/commissions/${c.id}`, { reply: v.reply, yes: !!v.yes }); x.close() })) } }, 'Reply') : c.reply])), 'None asked.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Studio'), form([field('Name', input('studio', { value: s.studio, required: true })), h('div', { class: 'row' }, field('Hold lasts, hours', input('holdHours', { type: 'number', value: s.holdHours })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Claystudio Shelf', screens, load: async () => { const s = await api('/settings'); return { title: s.studio, ...s } } })
guard(() => (q.has('shelf') ? shelfPage() : q.has('hold') ? holdPage(q.get('hold')) : app.show()))()
