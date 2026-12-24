import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'in box': 'good', held: 'warn', sold: 'bad', new: 'warn', offered: 'good', declined: 'bad' }
const burst = () => h('div', { class: 'burst' }, h('i'), h('b', {}, 'POW!'))
const issue = (c, currency, ...more) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${c.series} #${c.issue}`), badge(c.stage, tone[c.stage])), h('small', {}, `${c.sku} · ${c.year}`), h('b', { class: 'grade' }, c.grade), h('small', {}, c.defects), h('b', {}, money(c.price, currency)), ...more)

async function stockPage() {
  const q = input('q', { placeholder: 'Search series' })
  const list = h('div', { class: 'longbox' })
  let d
  const done = (r) => { if (r.token) location.search = '?mine=' + r.token; else toast('Check your email for your link') }
  const hold = (c) => () => { const x = dialog(`Hold ${c.series} #${c.issue}`, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Hold it', async (v) => { const r = await api('/public/hold', 'POST', { ...v, copy: c.id }); x.close(); done(r); await draw() })) }
  const draw = async () => { d = await api('/public/stock?q=' + encodeURIComponent(q.value)); swap(list, d.copies.map((c) => issue(c, d.currency, h('button', { class: 'primary', disabled: c.stage !== 'in box', onclick: hold(c) }, `Hold ${d.holdDays} days`)))) }
  q.addEventListener('input', guard(draw))
  await draw()
  swap(root, h('div', { class: 'page stack' }, burst(), h('h1', {}, d.shop), h('p', {}, 'Back issues, graded honestly. Every defect is written down.'), q, list, h('div', { class: 'split' }, h('div', { class: 'card' }, h('h2', {}, 'Want list'), form([field('Series', input('series', { required: true })), h('div', { class: 'row' }, field('Issue', input('issue', { type: 'number', required: true })), field('At least', select('lowest', d.grades.map((g) => [g, g]), 'Good'))), field('Email', input('email', { type: 'email', required: true }))], 'Tell me when it is in', async (v) => done(await api('/public/want', 'POST', { ...v, issue: Number(v.issue) })))), h('div', { class: 'card' }, h('h2', {}, 'Sell us your comics'), form([field('What have you got?', input('what', { required: true })), h('div', { class: 'row' }, field('About how many', input('count', { type: 'number', value: 50 })), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Send', async (v) => { await api('/public/sellus', 'POST', { ...v, count: Number(v.count) }); toast('Thank you, we will be in touch') })))))
}
async function minePage(token, given) {
  const d = given ?? await api('/public/mine/' + token)
  const send = async (body) => minePage(token, await api('/public/mine/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, burst(), h('p', {}, d.shop), h('h1', {}, 'Your shelf'), h('div', { class: 'card' }, h('h2', {}, 'Held for you'), table(['Comic', 'Grade', 'Price', 'Until', ''], d.holds.map((x) => tr([`${x.series} #${x.issue}`, x.grade, money(x.price, d.currency), new Date(x.until).toLocaleDateString(), h('button', { onclick: guard(() => send({ action: 'release', hold: x.hold })) }, 'Let it go')])), 'Nothing held.')), h('div', { class: 'card' }, h('h2', {}, 'Want list'), table(['Comic', 'At least', 'Last told', ''], d.wants.map((w) => tr([`${w.series} #${w.issue}`, w.lowest, w.told || 'not yet', h('button', { onclick: guard(() => send({ action: 'unwant', want: w.id })) }, 'Remove')])), 'Nothing wanted.'))))
}

const screens = {
  stock: { label: 'Boxes', async render(state) {
    const d = await api('/stock')
    const sold = (c) => () => { const n = input('price', { type: 'number', step: '0.01', value: (c.price / 100).toFixed(2) }); const x = dialog(`Sell ${c.sku}`, form([field('Price taken', n)], 'Sold', async () => { await api(`/copies/${c.id}/sell`, 'POST', { price: toCents(n.value) }); x.close(); await state.show() })) }
    return [head('Boxes', h('a', { href: '/?stock', target: '_blank' }, 'Public page')), h('div', { class: 'row' }, stat('Sold this month', money(d.takings, d.currency)), stat('Margin', money(d.margin, d.currency))), table(['Box', 'Ref', 'Comic', 'Grade', 'Price', 'State', ''], d.copies.map((c) => tr([c.box, c.sku, `${c.series} #${c.issue}`, c.grade, money(c.sold_price ?? c.price, d.currency), badge(c.held_by ? `held: ${c.held_by}` : c.state, tone[c.state]), c.state !== 'sold' ? h('button', { onclick: sold(c) }, 'Sold') : ''])), 'The boxes are empty.')]
  } },
  add: { label: 'Grade a comic', async render(state) {
    const d = await api('/stock')
    return [head('Grade a comic'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Series', input('series', { required: true })), field('Issue', input('issue', { type: 'number', required: true })), field('Year', input('year', { type: 'number', value: 1990 }))), h('div', { class: 'row' }, field('Grade', select('grade', d.grades.map((g) => [g, g]), 'Fine')), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Paid', input('cost', { type: 'number', step: '0.01', value: 0 })), field('Box', input('box', { value: 'A1' }))), field('Every defect, or "No defects found"', input('defects', { required: true }))], 'File it', async (v) => { const r = await api('/copies', 'POST', { ...v, issue: Number(v.issue), year: Number(v.year), price: toCents(v.price), cost: toCents(v.cost) }); toast(`${r.sku} filed${r.told ? `, ${r.told} told` : ''}`); state.view = 'stock'; await state.show() })), h('div', { class: 'card' }, h('h2', {}, 'Most wanted'), table(['Series', 'Issue', 'People'], d.wants.map((w) => tr([w.series, w.issue, w.n])), 'No wants yet.'))]
  } },
  offers: { label: 'Offered to us', owner: true, async render(state) {
    const d = await api('/stock')
    const answer = (o) => () => { const x = dialog(`Offer for ${o.name}`, form([field('Amount (0 to decline)', input('offer', { type: 'number', step: '0.01', value: 0 }))], 'Send', async (v) => { await api(`/offers/${o.id}`, 'POST', { offer: toCents(v.offer) }); x.close(); await state.show() })) }
    return [head('Offered to us'), table(['From', 'What', 'Count', 'State', ''], d.offers.map((o) => tr([`${o.name} (${o.email})`, o.what, o.count, badge(o.offer ? `offered ${money(o.offer, d.currency)}` : o.state, tone[o.state]), o.state === 'new' ? h('button', { class: 'primary', onclick: answer(o) }, 'Answer') : ''])), 'Nothing offered.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Hold for, days', input('holdDays', { type: 'number', value: s.holdDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Comicvault', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('stock') ? stockPage() : q.has('mine') ? minePage(q.get('mine')) : app.show()))()
