import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { planned: '', mashing: 'warn', fermenting: 'warn', conditioning: '', packaged: 'good' }
const sg = (g) => (g ? (g / 1000).toFixed(3) : '—')
const amount = (s, grams) => (s.unit === 'kg' ? `${(grams / 1000).toFixed(1)} kg` : `${grams} g`)

async function openBatch(state, n) {
  const [b, d] = await Promise.all([api('/batches/' + n), api('/brewery')])
  const post = async (what, body = {}) => { await api(`/batches/${n}/${what}`, 'POST', body); x.close(); await state.show(); await openBatch(state, n) }
  const x = dialog(`Batch ${b.n} · ${b.recipeName}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(b.stage, tone[b.stage]), h('span', {}, `${b.litres} L · ${b.date}`), b.abv != null && h('b', {}, `${b.abv}% ABV`)), h('small', {}, `target ${sg(b.target.og)} → ${sg(b.target.fg)} · measured ${sg(b.og)} → ${sg(b.gravity)}`),
    b.stage === 'planned' && [table(['Ingredient', 'Needed', 'In store'], b.needs.map((i) => tr([i.name, amount(i, i.need), i.short ? badge('short ' + amount(i, i.short), 'bad') : amount(i, i.grams)]))), h('button', { class: 'primary', onclick: guard(() => post('mash')) }, 'Start the mash')],
    b.stage === 'mashing' && form([h('div', { class: 'row' }, field('Tank', select('tank', d.tanks.filter((t) => !t.batch).map((t) => [t.id, `${t.name} (${t.litres} L)`]), '')), field('Original gravity, e.g. 1046', input('og', { type: 'number', value: b.target.og })))], 'Pitch and fill', (v) => post('ferment', { tank: v.tank, og: Number(v.og) })),
    ['fermenting', 'conditioning'].includes(b.stage) && form([h('div', { class: 'row' }, field('Gravity, e.g. 1012', input('gravity', { type: 'number', required: true })), field('Temperature °C', input('temp', { type: 'number' })))], 'Log reading', (v) => post('reading', { gravity: Number(v.gravity), temp: v.temp === '' ? null : Number(v.temp) })),
    b.stage === 'fermenting' && h('button', { onclick: guard(() => post('condition')) }, 'Ferment finished: condition'),
    b.stage === 'conditioning' && form([field('Keg codes filled, comma separated', input('kegs', { required: true, placeholder: 'K001, K002' }))], 'Package', (v) => post('package', v)),
    b.readings.length > 0 && table(['When', 'Gravity', '°C'], b.readings.map((r) => tr([new Date(r.at).toLocaleString(), sg(r.gravity), r.temp ?? '—'])))))
}

const screens = {
  cellar: { label: 'Cellar', async render(state) {
    const d = await api('/brewery')
    const plan = () => { const x = dialog('Plan a batch', form([field('Recipe', select('recipe', d.recipes.map((r) => [r.id, `${r.name} (${r.litres} L)`]), d.recipes[0]?.id)), h('div', { class: 'row' }, field('Litres', input('litres', { type: 'number', value: d.recipes[0]?.litres })), field('Brew day', input('date', { type: 'date', value: d.today })))], 'Plan', async (v) => { const r = await api('/batches', 'POST', { ...v, litres: Number(v.litres) }); x.close(); await state.show(); await openBatch(state, r.number) })) }
    const open = (b) => guard(() => openBatch(state, b.n))
    return [head('Cellar', d.recipes.length > 0 && h('button', { class: 'primary', onclick: plan }, 'Plan batch')), h('div', { class: 'tanks' }, d.tanks.map((t) => h('button', { class: 'tank ' + (t.batch?.stage ?? 'empty'), disabled: t.batch ? null : true, onclick: t.batch ? open(t.batch) : null }, h('b', {}, t.name), h('span', { class: 'vessel' }, h('i', { style: `height:${t.batch ? Math.round(t.batch.litres / t.litres * 100) : 0}%` })), h('small', {}, t.batch ? `${t.batch.recipeName} · ${sg(t.batch.gravity ?? t.batch.og)}` : `${t.litres} L empty`)))),
      table(['Batch', 'Beer', 'Stage', 'Brew day', 'Gravity', 'ABV'], d.batches.map((b) => tr([b.n, b.recipeName, badge(b.stage, tone[b.stage]), b.date, sg(b.gravity ?? b.og), b.abv != null ? b.abv + '%' : '—'], open(b))), 'No batches yet.')]
  } },
  stock: { label: 'Stock', async render(state) {
    const d = await api('/brewery')
    const receive = (s) => h('button', { onclick: () => { const x = dialog('Receive ' + s.name, form([field(s.unit === 'kg' ? 'Kilograms' : 'Grams', input('q', { type: 'number', step: '0.1', required: true }))], 'Add', async (v) => { await api(`/stock/${s.id}/receive`, 'POST', { grams: Math.round(Number(v.q) * (s.unit === 'kg' ? 1000 : 1)) }); x.close(); await state.show() })) } }, 'Receive')
    return [head('Stock'), table(['Ingredient', 'In store', '', ''], d.stock.map((s) => tr([s.name, amount(s, s.grams), s.grams <= s.low && badge('reorder', 'bad'), receive(s)]))), h('h2', {}, 'Recipes'), d.recipes.map((r) => h('div', { class: 'card' }, h('b', {}, `${r.name} · ${r.style} · ${r.litres} L · ${sg(r.og)} → ${sg(r.fg)}`), h('p', {}, r.parts.map((p) => { const s = d.stock.find((x) => x.id === p.stock); return `${amount(s, p.grams)} ${s.name.toLowerCase()}` }).join(', '))))]
  } },
  kegs: { label: 'Kegs', async render(state) {
    const rows = await api('/kegs')
    const move = (k) => h('button', { onclick: guard(async () => { const to = prompt(`Where is ${k.code} going? (a pub name, cellar, or empty)`, k.at === 'cellar' ? '' : 'empty'); if (to) { await api(`/kegs/${k.code}/move`, 'POST', { to }); await state.show() } }) }, 'Move')
    return [head('Kegs'), h('div', { class: 'kegs' }, rows.map((k) => h('div', { class: 'keg ' + (k.at === 'empty' ? 'empty' : '') }, h('b', {}, k.code), h('small', {}, k.beer ?? 'empty'), h('small', {}, k.at === 'empty' ? '' : k.at), move(k)))), !rows.length && h('p', { class: 'muted' }, 'No kegs registered.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([field('Register new kegs', input('count', { type: 'number', value: 10 }))], 'Register', async (v) => { await api('/kegs', 'POST', { count: Number(v.count) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Brewery'), form([field('Name', input('brewery', { value: state.data.brewery, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a tank'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Litres', input('litres', { type: 'number', value: 500 })))], 'Add', async (v) => { await api('/tanks', 'POST', { name: v.name, litres: Number(v.litres) }); toast('Added') }), h('h3', {}, 'Add an ingredient'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Unit', select('unit', [['kg', 'kg'], ['g', 'g']], 'kg')), field('Reorder below, grams', input('low', { type: 'number', value: 0 })))], 'Add', async (v) => { await api('/stock', 'POST', { name: v.name, unit: v.unit, low: Number(v.low) }); toast('Added') })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Brewlog', screens, load: async () => { const s = await api('/settings'); return { title: s.brewery, ...s } } })
guard(() => app.show())()
