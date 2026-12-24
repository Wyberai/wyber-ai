import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { collecting: 'warn', planting: 'good', growing: 'good', pledged: 'warn', received: 'good' }
const forest = () => h('div', { class: 'forest' }, Array.from({ length: 11 }, (_, i) => h('i', { style: `--i:${i};--s:${[1, .7, .9, .6][i % 4]}` })))
const mapLink = (g) => h('a', { href: `https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lon}#map=15/${g.lat}/${g.lon}`, target: '_blank', rel: 'noreferrer' }, `${g.lat}, ${g.lon} on the map`)
const bar = (g) => h('div', { class: 'bar' }, h('i', { class: 'funded', style: `width:${Math.min(100, (g.funded / g.capacity) * 100)}%` }), h('i', { class: 'planted', style: `width:${Math.min(100, (g.planted / g.capacity) * 100)}%` }))
const groveCard = (g, ...more) => h('article', { class: 'card stack' }, h('h2', {}, g.name), h('small', {}, `${g.place} · ${g.species}`), mapLink(g), h('p', {}, g.about), bar(g), h('small', {}, `${g.funded} funded · ${g.planted} planted · ${g.capacity} the grove holds`), g.survival && h('small', {}, `${g.survival.percent}% of ${g.survival.checked} checked were alive on ${g.survival.date}`), badge(g.stage, tone[g.stage]), ...more)

async function grovesPage() {
  const d = await api('/public/groves')
  const give = (g) => () => { const x = dialog(`Plant in ${g.name}`, form([h('div', { class: 'row' }, field('Trees', input('trees', { type: 'number', value: 3, min: 1, max: g.room })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Dedication (optional)', input('dedication')), h('label', { class: 'row' }, input('listed', { type: 'checkbox' }), 'List my name on this page')], `Pledge at ${money(g.price, d.currency)} a tree`, async (v) => { const r = await api('/public/give', 'POST', { ...v, trees: Number(v.trees), listed: !!v.listed, grove: g.id }); x.close(); location.search = '?gift=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, forest(), h('h1', {}, d.charity), h('p', {}, `Tree planting you can point to. ${d.totals.planted} planted so far.`), h('div', { class: 'groves' }, d.groves.map((g) => groveCard(g, h('b', {}, `${money(g.price, d.currency)} a tree`), g.room > 0 && h('button', { class: 'primary', onclick: give(g) }, 'Plant trees here')))), d.supporters.length > 0 && h('h2', {}, 'Recently'), d.supporters.map((s) => h('p', {}, `${s.name}: ${s.trees} in ${s.grove}${s.dedication ? `, “${s.dedication}”` : ''}`))))
}
async function giftPage(token) {
  const d = await api('/public/gift/' + token)
  swap(root, h('div', { class: 'page stack' }, h('div', { class: 'certificate' }, forest(), h('small', {}, d.charity), h('h1', {}, d.name), h('p', {}, `${d.trees} tree${d.trees === 1 ? '' : 's'} in ${d.grove.name}, ${d.grove.place}`), d.first ? h('b', {}, d.trees === 1 ? `Tree number ${d.first}` : `Trees ${d.first} to ${d.last}`) : h('b', {}, `Numbered when your ${money(d.amount, d.currency)} arrives`), d.dedication && h('p', {}, `“${d.dedication}”`), h('small', {}, d.grove.species), mapLink(d.grove), badge(d.planted ? 'in the ground' : d.state, d.planted ? 'good' : tone[d.state])), h('button', { onclick: () => window.print() }, 'Print certificate')))
}

const screens = {
  gifts: { label: 'Gifts', async render(state) {
    const d = await api('/office')
    const post = (path) => guard(async () => { await api(path, 'POST', {}); await state.show() })
    return [head('Gifts', h('a', { href: '/?groves', target: '_blank' }, 'Public page')), h('div', { class: 'row' }, stat('Raised', money(d.totals.raised, d.currency)), stat('Trees funded', d.totals.funded), stat('Planted', d.totals.planted)), table(['Name', 'Grove', 'Trees', 'Amount', 'Numbers', 'State', ''], d.gifts.map((g) => tr([`${g.name}, ${g.email}`, g.grove_name, g.trees, money(g.amount, d.currency), g.first ? `${g.first}-${g.first + g.trees - 1}` : '', badge(g.state, tone[g.state]), g.state === 'pledged' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post(`/gifts/${g.id}/received`) }, 'Money in'), h('button', { onclick: post(`/gifts/${g.id}/cancel`) }, 'Cancel')) : ''])), 'No gifts yet.')]
  } },
  groves: { label: 'Groves', async render(state) {
    const d = await api('/office')
    const plant = (g) => () => { const x = dialog(`Planting day: ${g.name}`, form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today })), field('Trees planted', input('trees', { type: 'number', value: Math.max(1, g.funded - g.planted) })), field('Volunteers', input('volunteers', { type: 'number', value: 0 }))), field('Note', input('note'))], 'Record', async (v) => { await api(`/groves/${g.id}/plant`, 'POST', { ...v, trees: Number(v.trees), volunteers: Number(v.volunteers) }); x.close(); await state.show() })) }
    const check = (g) => () => { const x = dialog(`Survival check: ${g.name}`, form([h('div', { class: 'row' }, field('Trees checked', input('checked', { type: 'number', required: true })), field('Alive', input('alive', { type: 'number', required: true })))], 'Publish', async (v) => { await api(`/groves/${g.id}/survey`, 'POST', { checked: Number(v.checked), alive: Number(v.alive) }); x.close(); await state.show() })) }
    return [head('Groves'), h('div', { class: 'groves' }, d.groves.map((g) => groveCard(g, h('div', { class: 'row' }, g.funded > g.planted && h('button', { class: 'primary', onclick: plant(g) }, 'Planting day'), g.planted > 0 && h('button', { onclick: check(g) }, 'Survival check'))))), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Grove', input('name', { required: true })), field('Place', input('place', { required: true }))), h('div', { class: 'row' }, field('Latitude', input('lat', { type: 'number', step: 'any', required: true })), field('Longitude', input('lon', { type: 'number', step: 'any', required: true })), field('Holds', input('capacity', { type: 'number', value: 500 })), field('Price a tree', input('price', { type: 'number', step: '0.01', value: 5 }))), field('Species', input('species', { required: true })), field('About', input('about', { required: true }))], 'Add or update grove', async (v) => { await api('/groves', 'POST', { ...v, capacity: Number(v.capacity), price: toCents(v.price) }); toast('Saved'); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Charity'), form([field('Name', input('charity', { value: s.charity, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Greenhand', screens, load: async () => { const s = await api('/settings'); return { title: s.charity, ...s } } })
guard(() => (q.has('groves') ? grovesPage() : q.has('gift') ? giftPage(q.get('gift')) : app.show()))()
