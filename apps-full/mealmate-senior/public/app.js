import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
const pot = () => h('div', { class: 'pot' }, h('i'), h('i'), h('i'), h('b'))

async function menuPage() {
  const d = await api('/public/menu')
  swap(root, h('div', { class: 'page stack' }, pot(), h('h1', {}, d.service), h('p', {}, 'A warm lunch brought to the door, and someone who notices.'), h('div', { class: 'week' }, [1, 2, 3, 4, 5].map((w) => h('section', { class: 'card stack' }, h('h2', {}, DAYS[w]), d.meals.filter((m) => m.weekday === w).map((m) => h('div', {}, h('b', {}, m.name), h('small', {}, [m.vegetarian ? 'vegetarian' : '', m.soft ? 'soft' : '', m.allergens ? `contains ${m.allergens}` : ''].filter(Boolean).join(' · ')))))))))
}
async function familyPage(token, given) {
  const d = given ?? await api('/public/family/' + token)
  const set = (date, skip) => guard(async () => familyPage(token, await api('/public/family/' + token, 'POST', { date, skip })))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.service), h('h1', {}, d.name), h('p', {}, `Diet: ${d.diet} · allergies: ${d.allergies} · ${money(d.price, d.currency)} a meal`), d.month && h('p', {}, `This month: ${d.month.meals} meals, ${money(d.month.total, d.currency)}`), table(['Day', 'Lunch', 'State', ''], d.days.map((x) => tr([x.date, x.meal ?? 'we will ring you', x.drop ? badge(`${x.drop.state} ${x.drop.at}`, x.drop.state === 'no answer' ? 'bad' : 'good') : x.skipped ? badge('not coming', 'warn') : 'coming', x.locked ? '' : h('button', { onclick: set(x.date, !x.skipped) }, x.skipped ? 'Bring it' : 'Skip')])), 'No days booked.')))
}

const screens = {
  round: { label: 'Round', async render(state) {
    const d = await api('/round')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    const missed = (c) => () => { const x = dialog(`No answer: ${c.name}`, form([field('What you saw', input('note', { required: true }))], 'Record and alert', async (v) => { await post(`/drops/${c.id}`, { state: 'no answer', note: v.note }); x.close(); toast('Contact told') })) }
    const follow = (w) => () => { const x = dialog(`${w.name}: ${w.phone}, contact ${w.contact}`, form([field('What happened', input('outcome', { required: true }))], 'Close', async (v) => { await post(`/welfare/${w.client}`, { date: w.date, outcome: v.outcome }); x.close() })) }
    return [head('Today’s round', h('a', { href: '/?menu', target: '_blank' }, 'Menu page'), h('button', { onclick: () => window.print() }, 'Print')), d.welfare.map((w) => h('div', { class: 'card alarm row' }, h('b', {}, `No answer: ${w.name}, ${w.address}`), h('small', {}, `${w.date} ${w.at} · ${w.note}`), h('button', { class: 'primary', onclick: follow(w) }, 'Followed up'))), h('div', { class: 'row' }, d.kitchen.map((k) => h('span', { class: 'count' }, h('b', {}, k.n), k.name))), h('ol', { class: 'stops' }, d.round.map((c) => h('li', { class: 'card stack' }, h('div', { class: 'row' }, h('span', { class: 'num' }, c.stop), h('div', {}, h('b', {}, c.name), h('small', {}, `${c.address} · ${c.phone}`)), c.drop && badge(`${c.drop.state} ${c.drop.at}`, c.drop.state === 'no answer' ? 'bad' : 'good')), h('p', {}, c.meal ?? 'NO SAFE DISH: ring before leaving', c.allergies.toLowerCase() !== 'none' && ' ', c.allergies.toLowerCase() !== 'none' && badge(`allergy: ${c.allergies}`, 'bad')), c.door && h('small', {}, c.door), !c.drop && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post(`/drops/${c.id}`, { state: 'eaten in' })) }, 'Handed over'), h('button', { onclick: guard(() => post(`/drops/${c.id}`, { state: 'left safely' })) }, 'Left safely'), h('button', { class: 'danger', onclick: missed(c) }, 'No answer'))))), !d.round.length && h('p', { class: 'muted' }, 'No lunches today.')]
  } },
  people: { label: 'People', async render(state) {
    const d = await api('/clients')
    const boss = state.me.role === 'owner'
    const edit = (c) => () => { const boxes = [1, 2, 3, 4, 5].map((w) => [w, h('input', { type: 'checkbox', checked: c ? c.days.split(',').includes(String(w)) : true })]); const x = dialog(c ? c.name : 'Add someone', form([h('div', { class: 'row' }, field('Name', input('name', { required: true, value: c?.name ?? '' })), field('Phone', input('phone', { required: true, value: c?.phone ?? '' })), field('Stop number', input('stop', { type: 'number', value: c?.stop ?? d.clients.length + 1 }))), field('Address', input('address', { required: true, value: c?.address ?? '' })), h('div', { class: 'row' }, boxes.map(([w, b]) => h('label', { class: 'row' }, b, DAYS[w].slice(0, 3)))), h('div', { class: 'row' }, field('Diet', select('diet', ['any', 'vegetarian', 'soft'].map((v) => [v, v]), c?.diet ?? 'any')), field('Allergies', input('allergies', { required: true, value: c?.allergies ?? 'none' })), field('Price a meal', input('price', { type: 'number', step: '0.01', value: c ? c.price / 100 : 7 }))), field('At the door', input('door', { value: c?.door ?? '' })), h('div', { class: 'row' }, field('Who to ring', input('contact', { required: true, value: c?.contact ?? '' })), field('Their email', input('contact_email', { type: 'email', required: true, value: c?.contact_email ?? '' })))], 'Save', async (v) => { await api('/clients', 'POST', { ...v, id: c?.id, stop: Number(v.stop), price: toCents(v.price), days: boxes.filter(([, b]) => b.checked).map(([w]) => w) }); x.close(); await state.show() })) }
    const st = boss ? await api('/statement') : []
    return [head('People', h('button', { class: 'primary', onclick: edit(null) }, 'Add someone')), table(['Stop', 'Name', 'Days', 'Diet', 'Allergies', 'Contact', '', ''], d.clients.map((c) => tr([c.stop, c.name, c.days.split(',').map((w) => DAYS[w].slice(0, 3)).join(' '), c.diet, c.allergies, c.contact, h('a', { href: '/?family=' + c.link, target: '_blank' }, 'family page'), h('button', { onclick: edit(c) }, 'Edit')])), 'No one yet.'), boss && h('h2', {}, 'This month'), boss && table(['Name', 'Bill to', 'Meals', 'Total'], st.map((s) => tr([s.name, s.contact, s.meals, money(s.total, d.currency)])), ''), h('h2', {}, 'Menu'), table(['Day', 'Dish', 'Allergens', 'Soft', 'Veg'], d.meals.map((m) => tr([DAYS[m.weekday], m.name, m.allergens, m.soft ? 'yes' : '', m.vegetarian ? 'yes' : ''])), 'No dishes.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Day', select('weekday', [1, 2, 3, 4, 5].map((w) => [String(w), DAYS[w]]), '1')), field('Dish', input('name', { required: true })), field('Allergens', input('allergens')), h('label', { class: 'row' }, input('soft', { type: 'checkbox' }), 'soft'), h('label', { class: 'row' }, input('vegetarian', { type: 'checkbox' }), 'vegetarian'))], 'Add or update dish', async (v) => { await api('/meals', 'POST', { ...v, weekday: Number(v.weekday), soft: !!v.soft, vegetarian: !!v.vegetarian }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Service'), form([field('Name', input('service', { value: s.service, required: true })), h('div', { class: 'row' }, field('Family changes close at, hour', input('cutoff', { type: 'number', value: s.cutoff })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Mealmate', screens, load: async () => { const s = await api('/settings'); return { title: s.service, ...s } } })
guard(() => (q.has('menu') ? menuPage() : q.has('family') ? familyPage(q.get('family')) : app.show()))()
