import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const GRADES = ['M', 'NM', 'VG+', 'VG', 'G']
const hue = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7)
const sleeve = (c) => h('div', { class: 'sleeve', style: `--h:${hue(c.artist + c.title)}` }, h('div', { class: 'disc' }), h('div', { class: 'art' }, h('b', {}, c.title), h('span', {}, c.artist)))

async function cratesPage(q = '') {
  const s = await api('/public/crates?q=' + encodeURIComponent(q))
  const hold = (c) => () => { const d = dialog(`Hold ${c.title}`, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], `Hold for ${s.holdDays} days`, async (v) => { const r = await api('/public/hold', 'POST', { ...v, copy: c.id }); d.close(); toast(`${r.sku} is yours until ${r.until}`); await cratesPage(q) })) }
  const want = () => { const d = dialog('Looking for something?', form([field('Artist', input('artist', { required: true })), field('Title (blank = anything by them)', input('title')), field('Email', input('email', { type: 'email', required: true }))], 'Add to want list', async (v) => { await api('/public/want', 'POST', v); d.close(); toast('We will write when it comes in') })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.shop), form([field('Search artist, title or genre', input('q', { value: q }))], 'Dig', (v) => cratesPage(v.q)), h('button', { onclick: want }, 'Want list'), h('div', { class: 'crates' }, s.copies.map((c, i) => h('article', { class: 'record', style: `--i:${i % 12}` }, sleeve(c), h('small', {}, `${c.year ?? ''} ${c.genre} · vinyl ${c.vinyl}, sleeve ${c.sleeve}`), c.note && h('small', {}, c.note), h('div', { class: 'row' }, h('b', {}, money(c.price, s.currency)), badge(c.stage, c.stage === 'rare' ? 'warn' : ''), c.state === 'held' ? badge('on hold') : h('button', { class: 'primary', onclick: hold(c) }, 'Hold')))), !s.copies.length && h('p', {}, 'Nothing by that name in the racks.'))))
}

const screens = {
  racks: { label: 'Racks', async render(state) {
    const d = await api('/racks')
    const cur = d.currency
    const post = async (c, what, body = {}) => { await api(`/copies/${c.id}/${what}`, 'POST', body); await state.show() }
    const add = () => { const x = dialog('Buy in', form([h('div', { class: 'row' }, field('Artist', input('artist', { required: true })), field('Title', input('title', { required: true }))), h('div', { class: 'row' }, field('Year', input('year', { type: 'number' })), field('Genre', input('genre', { required: true })), field('Vinyl', select('vinyl', GRADES.map((g) => [g, g]), 'VG+')), field('Sleeve', select('sleeve', GRADES.map((g) => [g, g]), 'VG+'))), h('div', { class: 'row' }, field('Paid', input('cost', { type: 'number', step: '0.01', required: true })), field('Sell for', input('price', { type: 'number', step: '0.01', required: true })), field('Bought from', input('seller', { required: true }))), field('Note on condition', input('note'))], 'Add to racks', async (v) => { const r = await api('/copies', 'POST', { ...v, cost: toCents(v.cost), price: toCents(v.price) }); x.close(); toast(r.told ? `${r.sku}: ${r.told} person(s) on the want list told` : r.sku); await state.show() })) }
    return [head('Racks', h('a', { href: '/?crates', target: '_blank' }, 'Shop page'), h('button', { class: 'primary', onclick: add }, 'Buy in')), table(['Ref', 'Artist', 'Title', 'Grade', 'Price', '', ''], d.copies.map((c) => tr([c.sku, c.artist, c.title, `${c.vinyl}/${c.sleeve}`, money(c.price, cur), c.state === 'held' ? badge(`held: ${c.hold_name} to ${c.hold_until}`, 'warn') : badge(c.stage), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Sold ${c.title} for ${money(c.price, cur)}?`)) await post(c, 'sell') }) }, 'Sold'), c.state === 'held' && h('button', { onclick: guard(() => post(c, 'release')) }, 'Release'), state.me.role === 'owner' && h('button', { onclick: guard(async () => { const v = prompt('New price', (c.price / 100).toFixed(2)); if (v) await post(c, 'price', { price: toCents(v) }) }) }, 'Price'))])), 'The racks are empty.'), h('h2', {}, 'Wanted'), table(['Artist', 'Title', 'People'], d.wants.map((w) => tr([w.artist, w.title || 'anything', w.people])), 'No requests yet.')]
  } },
  money: { label: 'Money', owner: true, async render() {
    const [m, d] = [await api('/margin'), await api('/racks')]
    return [head('Last 30 days'), h('div', { class: 'stats' }, stat('Sold', m.sold), stat('Takings', money(m.takings, d.currency)), stat('Margin', money(m.margin, d.currency)), stat('Tied up in stock', money(m.tied, d.currency))), m.stale > 0 && h('p', {}, `${m.stale} record(s) unsold for six months.`), bars('Margin by genre, cents', m.genres)]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Hold for, days', input('holdDays', { type: 'number', value: s.holdDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Spindle', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('crates') ? cratesPage() : app.show()))()
