import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const LIGHT = ['dim corner', 'metres from a window', 'bright, no sun', 'direct sun']
const tone = { 'in stock': 'good', few: 'warn', out: 'bad' }
const leaf = (i) => h('div', { class: 'pot', style: `--i:${i}` }, [0, 1, 2, 3, 4].map((n) => h('i', { style: `--n:${n}` })), h('b', {}))

async function shopPage(light = 2, pets = false) {
  const s = await api(`/public/plants?light=${light}&pets=${pets ? 1 : 0}`)
  const reserve = (p) => () => { const d = dialog(`Set aside a ${p.name}`, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Which room?', input('room', { value: 'Living room' }))], 'Reserve, pay in the shop', async (v) => { await api('/public/reserve', 'POST', { ...v, plant: p.id }); d.close(); toast('Set aside. Your plant page is in your email.'); await shopPage(light, pets) })) }
  const cb = h('input', { type: 'checkbox', checked: pets, onchange: guard(() => shopPage(light, cb.checked)) })
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.shop), h('p', {}, 'Where will it live? We will say no when the answer is no.'), h('div', { class: `room l${light}` }, LIGHT.map((l, i) => h('button', { class: i === light ? 'primary' : '', onclick: guard(() => shopPage(i, pets)) }, l))), h('label', { class: 'row' }, cb, 'There are pets'), h('div', { class: 'bench' }, s.plants.map((p, i) => h('article', { class: 'card stack' + (p.fits ? '' : ' no') }, leaf(i), h('h2', {}, p.name), h('small', {}, p.latin), h('p', {}, p.fits ? p.care : `Not here: ${p.why}.`), h('div', { class: 'row' }, h('b', {}, money(p.price, s.currency)), badge(p.stage, tone[p.stage]), h('small', {}, `water every ${p.water_days} days`)), p.fits && p.stage !== 'out' && h('button', { class: 'primary', onclick: reserve(p) }, 'Reserve'))))))
}
async function homePage(token, given) {
  const d = given ?? await api('/public/home/' + token)
  const send = async (body) => homePage(token, await api('/public/home/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.shop), h('h1', {}, `${d.name}'s plants`), h('div', { class: 'bench' }, d.plants.map((p, i) => h('article', { class: 'card stack' }, leaf(i), h('h2', {}, p.name), h('small', {}, p.room), p.state === 'reserved' ? badge('waiting for you in the shop', 'warn') : p.state === 'lost' ? badge('lost', 'bad') : [badge(p.thirsty ? 'check the soil today' : `next water ${p.due}`, p.thirsty ? 'warn' : 'good'), h('p', {}, p.care), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => send({ plant: p.id, action: 'watered' })) }, 'Watered'), h('button', { onclick: guard(async () => { const q = prompt('What is wrong?'); if (q) await send({ plant: p.id, action: 'ask', question: q }) }) }, 'Ask us'), h('button', { onclick: guard(async () => { if (confirm('Sorry. Mark it as lost?')) await send({ plant: p.id, action: 'lost' }) }) }, 'It died'))], p.questions.map((q) => h('p', {}, h('b', {}, q.asked), h('br'), q.answer ?? 'Waiting for an answer.')))))))
}

const screens = {
  shop: { label: 'Shop', async render(state) {
    const d = await api('/shop')
    const step = (o, s) => guard(async () => { await api('/reserved/' + o.id, 'POST', { step: s }); await state.show() })
    return [head('Shop', h('a', { href: '/?plants', target: '_blank' }, 'Plant finder'), h('button', { onclick: guard(async () => { const r = await api('/remind', 'POST', {}); toast(`${r.sent} reminder(s)`) }) }, 'Send water reminders')), h('h2', {}, 'Set aside'), table(['Plant', 'For', 'Since', 'Price', ''], d.reserved.map((o) => tr([o.plant, `${o.name}, ${o.email}`, o.ordered, money(o.price, d.currency), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: step(o, 'collected') }, 'Collected'), h('button', { onclick: step(o, 'cancelled') }, 'Back on shelf'))])), 'Nothing set aside.'), h('h2', {}, 'Questions'), table(['Plant', 'Question', 'Last watered', ''], d.questions.map((q) => tr([`${q.plant}, ${q.name}'s ${q.room}`, q.asked, q.watered ?? '', q.answer ? h('small', {}, q.answer) : h('button', { class: 'primary', onclick: guard(async () => { const a = prompt(q.asked); if (a) { await api('/questions/' + q.id, 'POST', { answer: a }); await state.show() } }) }, 'Answer')])), 'No questions.')]
  } },
  plants: { label: 'Plants', async render(state) {
    const d = await api('/shop')
    const lights = LIGHT.map((l, i) => [i, l])
    return [head('Plants'), table(['Plant', 'Light', 'Water', 'Pets', 'Stock'], d.plants.map((p) => tr([p.name, `${LIGHT[p.light_min]} to ${LIGHT[p.light_max]}`, `${p.water_days} days`, p.pet_safe ? 'safe' : 'no', badge(String(p.stock), tone[p.stage])])), ''), h('h2', {}, 'What survives'), table(['Plant', 'Gone home', 'Lost'], d.survival.map((s) => tr([s.name, s.sold, s.lost])), 'Nothing sold yet.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Latin name', input('latin', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Received', input('stock', { type: 'number', value: 6 }))), h('div', { class: 'row' }, field('Least light', select('light_min', lights, 1)), field('Most light', select('light_max', lights, 2)), field('Water every, days', input('water_days', { type: 'number', value: 7 })), field('Safe for pets', select('pet_safe', [['', 'No'], ['1', 'Yes']], ''))), field('Care note', input('care'))], 'Add or restock', async (v) => { await api('/plants', 'POST', { ...v, price: toCents(v.price), stock: Number(v.stock), light_min: Number(v.light_min), light_max: Number(v.light_max), water_days: Number(v.water_days), pet_safe: !!v.pet_safe }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Plantparent', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('plants') ? shopPage() : q.has('home') ? homePage(q.get('home')) : app.show()))()
