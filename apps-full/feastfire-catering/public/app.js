import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { booking: 'good', 'few dates': 'warn', full: 'bad', enquiry: 'warn', quoted: 'warn', accepted: 'good', confirmed: 'good', done: 'good', lapsed: 'bad', cancelled: 'bad' }
const fire = () => h('div', { class: 'fire' }, h('i'), h('i'), h('i'), h('b'))
const dietFields = (v = {}) => [h('div', { class: 'row' }, field('Vegetarian', input('veg', { type: 'number', value: v.veg ?? 0, min: 0 })), field('Vegan', input('vegan', { type: 'number', value: v.vegan ?? 0, min: 0 })), field('Gluten free', input('gluten_free', { type: 'number', value: v.gluten_free ?? 0, min: 0 }))), field('Allergies', input('allergies', { value: v.allergies ?? '' }))]
const nums = (v) => ({ ...v, guests: Number(v.guests), veg: Number(v.veg), vegan: Number(v.vegan), gluten_free: Number(v.gluten_free) })

async function menusPage() {
  const d = await api('/public/menus')
  const ask = (m) => () => { const note = h('small', {}, ' '); const when = input('date', { type: 'date', min: d.today, required: true }); when.addEventListener('change', guard(async () => { const r = await api('/public/day/' + when.value); note.textContent = `That day: ${r.stage}` })); const x = dialog(m.name, form([h('div', { class: 'row' }, field('Day', when), field('Guests', input('guests', { type: 'number', value: m.minimum, min: m.minimum }))), note, field('Where', input('place', { required: true })), ...dietFields(), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Ask for a quote', async (v) => { const r = await api('/public/enquire', 'POST', { ...nums(v), menu: m.id }); x.close(); location.search = '?event=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, fire(), h('h1', {}, d.company), h('p', {}, `Feed a crowd without cooking. Book at least ${d.noticeDays} days ahead.`), h('div', { class: 'menus' }, d.menus.map((m) => h('article', { class: 'card stack' }, h('h2', {}, m.name), h('p', {}, m.about), h('b', { class: 'price' }, `${money(m.per_head, d.currency)} a head`), h('small', {}, `from ${m.minimum} guests`), h('button', { class: 'primary', onclick: ask(m) }, 'Check a date'))))))
}
async function eventPage(token, given) {
  const e = given ?? await api('/public/event/' + token)
  const send = async (body) => eventPage(token, await api('/public/event/' + token, 'POST', body))
  const change = () => { const x = dialog('Change numbers', form([field('Guests', input('guests', { type: 'number', value: e.guests })), ...dietFields(e)], 'Save', async (v) => { await send({ ...nums(v), action: 'change' }); x.close() })) }
  swap(root, h('div', { class: 'page stack' }, fire(), h('div', { class: 'card stack' }, h('p', {}, e.company), h('h1', {}, e.ref), badge(e.state, tone[e.state]), h('b', {}, `${e.menu} for ${e.guests} on ${e.date}`), h('p', {}, e.place), h('small', {}, `${e.veg} vegetarian, ${e.vegan} vegan, ${e.gluten_free} gluten free${e.allergies ? ` · ${e.allergies}` : ''}`), h('h2', {}, `${e.state === 'enquiry' ? 'About ' : ''}${money(e.total, e.currency)}`), e.deposit > 0 && h('p', {}, `Deposit ${money(e.deposit, e.currency)} · paid ${money(e.paid, e.currency)}`), e.state === 'quoted' && h('div', { class: 'stack' }, h('small', {}, `Quote holds until ${e.expires}`), h('button', { class: 'primary', onclick: guard(() => send({ action: 'accept' })) }, 'Accept the quote')), !['done', 'cancelled', 'lapsed'].includes(e.state) && h('div', { class: 'row' }, h('button', { onclick: change }, 'Change numbers'), h('button', { onclick: guard(async () => { if (confirm('Cancel the event?')) await send({ action: 'cancel' }) }) }, 'Cancel')))))
}

const screens = {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/diary')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const owner = state.me.role === 'owner'
    const quote = (e) => () => { const x = dialog(`Quote ${e.ref}`, form([field('Travel and staff on top of the menu', input('travel', { type: 'number', step: '0.01', value: (e.travel / 100).toFixed(2) }))], 'Send quote', async (v) => { await post(`/events/${e.id}/quote`, { travel: toCents(v.travel) }); x.close() })) }
    const pay = (e) => () => { const n = input('amount', { type: 'number', step: '0.01', value: ((e.paid ? e.total - e.paid : e.deposit) / 100).toFixed(2) }); const x = dialog(`Money for ${e.ref}`, form([field('Amount received', n)], 'Record', async () => { await post(`/events/${e.id}/pay`, { amount: toCents(n.value) }); x.close() })) }
    return [head('Diary', h('a', { href: '/?menus', target: '_blank' }, 'Public page')), stat('Still to collect', money(d.owed, d.currency)), h('div', { class: 'menus' }, d.events.map((e) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, e.date), badge(e.state, tone[e.state])), h('b', {}, `${e.ref} ${e.name} · ${e.guests} guests`), h('small', {}, `${e.menu_name} · ${e.place}`), h('small', {}, `${e.veg} veg, ${e.vegan} vegan, ${e.gluten_free} GF${e.allergies ? ` · ${e.allergies}` : ''}`), h('small', {}, `${money(e.paid, d.currency)} of ${money(e.total, d.currency)}`), h('div', { class: 'row' }, owner && ['enquiry', 'quoted', 'lapsed'].includes(e.state) && h('button', { class: 'primary', onclick: quote(e) }, e.state === 'enquiry' ? 'Quote' : 'Quote again'), ['accepted', 'confirmed', 'done'].includes(e.state) && e.paid < e.total && h('button', { onclick: pay(e) }, 'Take money'), e.state === 'confirmed' && e.date <= d.today && h('button', { onclick: guard(() => post(`/events/${e.id}/done`)) }, 'Done')))), !d.events.length && h('p', { class: 'muted' }, 'Nothing in the diary.'))]
  } },
  shop: { label: 'Shopping list', async render() {
    const d = await api('/diary')
    return [head(`Shopping list ${d.from} to ${d.to}`), h('div', { class: 'card' }, table(['Item', 'Amount'], d.shopping.map((s) => tr([s.item, `${s.qty} ${s.unit}`])), 'Nothing booked this week.'))]
  } },
  menus: { label: 'Menus', owner: true, async render(state) {
    const d = await api('/diary')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Menus'), h('div', { class: 'menus' }, d.menus.map((m) => h('article', { class: 'card stack' }, h('h2', {}, m.name), h('small', {}, `${money(m.per_head, d.currency)} a head, from ${m.minimum}`), m.ingredients.map((i) => h('small', {}, `${i.item}: ${i.per10} ${i.unit} per ten`)), form([h('div', { class: 'row' }, field('Ingredient', input('item', { required: true })), field('Per ten', input('per10', { type: 'number', step: '0.1', value: 1 })), field('Unit', input('unit', { value: 'kg' })))], 'Set', (v) => post(`/menus/${m.id}/ingredients`, { ...v, per10: Number(v.per10) }))))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Menu', input('name', { required: true })), field('About', input('about', { required: true })), field('A head', input('per_head', { type: 'number', step: '0.01', required: true })), field('Fewest guests', input('minimum', { type: 'number', value: 20 })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Off'))], 'Save menu', (v) => post('/menus', { ...v, per_head: toCents(v.per_head), minimum: Number(v.minimum), off: !!v.off })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: s.company, required: true })), h('div', { class: 'row' }, field('Events a day', input('eventsPerDay', { type: 'number', value: s.eventsPerDay })), field('Guests a day', input('guestsPerDay', { type: 'number', value: s.guestsPerDay })), field('Deposit %', input('depositPercent', { type: 'number', value: s.depositPercent })), field('Quote lasts, days', input('quoteDays', { type: 'number', value: s.quoteDays })), field('Notice, days', input('noticeDays', { type: 'number', value: s.noticeDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Feastfire Catering', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('menus') ? menusPage() : q.has('event') ? eventPage(q.get('event')) : app.show()))()
