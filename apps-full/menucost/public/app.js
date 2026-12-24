import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = ['idea', 'costed', 'trialling', 'on menu']
const gauge = (r, target) => h('div', { class: 'plate' + (r.under ? ' under' : ''), style: `--p:${Math.max(0, r.margin ?? 0)}`, title: `target ${target}%` }, h('b', {}, r.margin == null ? '—' : r.margin + '%'))

async function open(state, id) {
  const [r, ingredients, all] = await Promise.all([api('/recipes/' + id), api('/ingredients'), api('/recipes')])
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const options = [...ingredients.map((i) => ['i:' + i.id, `${i.name} (${i.unit})`]), ...all.filter((x) => x.id !== id).map((x) => ['r:' + x.id, `Sub-recipe: ${x.name} (portion)`])]
  const d = dialog(r.name, h('div', { class: 'stack' }, h('div', { class: 'row' }, gauge(r, state.data.target), h('div', {}, h('p', {}, `Makes ${r.portions} · batch ${cash(r.batchCost)} · portion ${cash(r.portionCost)}`), h('p', {}, `Sells at ${r.price ? cash(r.price) : 'no price yet'} · ${cash(r.suggested)} would hit ${state.data.target}%`), h('div', { class: 'row' }, r.allergens.map((a) => badge(a, 'warn'))))),
    table(['What', 'Qty', 'Cost', ''], r.lines.map((l) => tr([l.name, `${l.qty} ${l.unit}`, cash(l.cost), h('button', { class: 'ghost', 'aria-label': 'Remove ' + l.name, onclick: guard(async () => { await api('/parts/' + l.id, 'DELETE'); await again() }) }, '×')])), 'No ingredients yet.'),
    options.length > 0 && form([h('div', { class: 'row' }, field('Add', select('what', options, options[0][0])), field('Quantity', input('qty', { type: 'number', step: '0.1', required: true })))], 'Add line', async (v) => { const [kind, ref] = v.what.split(':'); await api(`/recipes/${id}/parts`, 'POST', { [kind === 'i' ? 'ingredientId' : 'subId']: ref, qty: Number(v.qty) }); await again() }),
    boss && form([field('Selling price', input('price', { type: 'number', step: '0.01', value: r.price / 100 })), field('Method', h('textarea', { name: 'method', rows: 4 }, r.method))], 'Save', async (v) => { await api('/recipes/' + id, 'PATCH', { price: toCents(v.price || 0), method: v.method }); await again() }),
    h('div', { class: 'row' }, STAGES.map((s) => h('button', { class: r.stage === s ? 'primary' : '', onclick: guard(async () => { await api(`/recipes/${id}/stage`, 'POST', { stage: s }); await again() }) }, s)))))
}

const screens = {
  menu: { label: 'Dishes', async render(state) {
    const rows = await api('/recipes')
    const add = () => { const d = dialog('New recipe', form([field('Name', input('name', { required: true })), field('Portions it makes', input('portions', { type: 'number', value: 8, step: '0.5' }))], 'Create', async (v) => { const x = await api('/recipes', 'POST', { name: v.name, portions: Number(v.portions) }); d.close(); await state.show(); await open(state, x.id) })) }
    return [head('Dishes', h('a', { href: '/?allergens', target: '_blank' }, 'Allergen sheet'), h('button', { class: 'primary', onclick: add }, 'New recipe')), STAGES.slice().reverse().map((s) => { const list = rows.filter((r) => r.stage === s); return list.length > 0 && [h('h2', {}, s), h('div', { class: 'dishes' }, list.map((r) => h('button', { class: 'dish', onclick: guard(() => open(state, r.id)) }, gauge(r, state.data.target), h('b', {}, r.name), h('small', {}, `cost ${cash(r.portionCost)} · price ${r.price ? cash(r.price) : '—'}`), r.under && badge('below target', 'bad'))))] }), !rows.length && h('p', { class: 'muted' }, 'Add your first recipe.')]
  } },
  store: { label: 'Store cupboard', async render(state) {
    const rows = await api('/ingredients')
    const reprice = (i) => guard(async () => { const v = prompt(`New price for ${i.pack_size} ${i.unit} of ${i.name}`, String(i.pack_price / 100)); if (!v) return; const r = await api(`/ingredients/${i.id}/price`, 'POST', { price: toCents(v) }); toast(r.nowUnder.length ? 'Now below target: ' + r.nowUnder.join(', ') : 'Updated'); await state.show() })
    return [head('Store cupboard'), table(['Ingredient', 'Pack', 'Price', 'Usable', 'Allergens', 'Last change', ''], rows.map((i) => tr([i.name, `${i.pack_size} ${i.unit}`, cash(i.pack_price), i.yield + '%', i.allergens || '—', i.history[0] ? `${cash(i.history[0].was)} → ${cash(i.history[0].now)}, ${when(i.history[0].at)}` : '—', state.me.role === 'owner' && h('button', { onclick: reprice(i) }, 'New price')])), 'Nothing yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Unit', select('unit', [['g', 'grams'], ['ml', 'millilitres'], ['each', 'each']], 'g')), field('Pack size', input('packSize', { type: 'number', required: true }))), h('div', { class: 'row' }, field('Pack price', input('packPrice', { type: 'number', step: '0.01', required: true })), field('Usable %', input('yield', { type: 'number', value: 100 })), field('Allergens, comma separated', input('allergens')))], 'Add ingredient', async (v) => { await api('/ingredients', 'POST', { ...v, packSize: Number(v.packSize), packPrice: toCents(v.packPrice), yield: Number(v.yield) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Kitchen'), form([field('Name', input('kitchen', { value: state.data.kitchen, required: true })), field('Target margin %', input('target', { type: 'number', value: state.data.target })), field('Sales tax in the price %', input('tax', { type: 'number', value: state.data.tax })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function allergens() {
  const a = await api('/public/allergens')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, a.kitchen), h('p', {}, 'Allergens by dish. Ask us if you are unsure.'), table(['Dish', 'Contains'], a.dishes.map((d) => tr([d.name, d.allergens.join(', ') || 'none of the listed allergens'])), 'No dishes published.'), h('button', { onclick: () => print() }, 'Print')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Menucost', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.kitchen, ...s } } })
guard(() => (q.has('allergens') ? allergens() : app.show()))()
