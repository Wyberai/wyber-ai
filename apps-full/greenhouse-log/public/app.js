import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { sown: '', germinated: 'warn', 'potted on': '', ready: 'good' }
const GROW = { sown: 1, germinated: 2, 'potted on': 3, ready: 4 }
const plant = (stage) => h('span', { class: `plant g${GROW[stage]}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))

async function openBatch(state, n, d) {
  const b = await api('/batches/' + n)
  const post = async (what, body = {}) => { await api(`/batches/${n}/${what}`, 'POST', body); x.close(); await state.show() }
  const benches = d.benches.map((v) => [v.id, `${v.name} (${v.trays - v.used} free)`])
  const x = dialog(`Sowing ${b.n} · ${b.crop}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(b.stage, tone[b.stage]), h('span', {}, `sown ${b.sown}`), b.germination != null && h('span', {}, `${b.germination}% came up (expect ${b.expected}%)`), b.plants != null && h('b', {}, `${b.plants - b.sold} plants`)),
    b.stage === 'sown' && form([field(`Seedlings up, of ${b.seeds}`, input('up', { type: 'number', min: 0, max: b.seeds, required: true }))], 'Record count', (v) => post('germinate', { up: Number(v.up) })),
    b.stage === 'germinated' && form([h('div', { class: 'row' }, field('Plants potted', input('plants', { type: 'number', value: b.plants })), field('Trays or crates', input('trays', { type: 'number', value: b.trays })), field('To bench', select('bench', benches, b.bench)))], 'Pot on', (v) => post('pot', { plants: Number(v.plants), trays: Number(v.trays), bench: v.bench })),
    b.stage === 'potted on' && h('button', { class: 'primary', onclick: guard(() => post('ready')) }, 'Ready to sell'),
    b.stage === 'ready' && form([field('Plants sold', input('count', { type: 'number', min: 1, required: true }))], 'Record sale', (v) => post('sell', { count: Number(v.count) })),
    b.plants != null && h('details', {}, h('summary', {}, 'Record a loss'), form([field('How many', input('count', { type: 'number', min: 1, required: true })), field('Why', input('why', { required: true }))], 'Record', (v) => post('loss', { count: Number(v.count), why: v.why }))),
    h('ul', {}, b.events.map((e) => h('li', {}, `${e.date} · ${e.what} (${e.who})`)))))
}

const screens = {
  house: { label: 'Glasshouse', async render(state) {
    const d = await api('/glasshouse')
    const sow = () => { if (!d.crops.length || !d.benches.length) return toast('Add crops and benches first', 'bad'); const x = dialog('Record a sowing', form([field('Crop', select('crop', d.crops.map((c) => [c.id, c.name]), d.crops[0].id)), h('div', { class: 'row' }, field('Seeds', input('seeds', { type: 'number', value: 100 })), field('Bench', select('bench', d.benches.map((v) => [v.id, `${v.name} (${v.trays - v.used} free)`]), d.benches[0].id)), field('Date', input('date', { type: 'date', value: d.today, max: d.today })))], 'Sow', async (v) => { const r = await api('/batches', 'POST', { ...v, seeds: Number(v.seeds) }); toast(`Sowing ${r.number}, ${r.trays} tray(s)`); x.close(); await state.show() })) }
    const jobs = d.batches.filter((b) => b.due && b.due <= d.today)
    return [head('Glasshouse', h('a', { href: '/?available', target: '_blank' }, 'Availability page'), h('button', { class: 'primary', onclick: sow }, 'New sowing')), jobs.length > 0 && h('div', { class: 'card' }, h('b', {}, 'Due now'), jobs.map((b) => h('div', {}, `${b.task}: ${b.crop} #${b.n} `, b.late && badge('since ' + b.due, 'bad')))), d.benches.map((v) => h('section', { class: 'bench' }, h('div', { class: 'row' }, h('h2', {}, v.name), h('small', {}, `${v.used} of ${v.trays} trays`)), h('div', { class: 'trays' }, d.batches.filter((b) => b.bench === v.id).map((b) => h('button', { class: 'tray', onclick: guard(() => openBatch(state, b.n, d)) }, plant(b.stage), h('b', {}, b.crop), h('small', {}, `#${b.n} · ${b.trays} tray(s)`), badge(b.stage, tone[b.stage]))))))]
  } },
  plan: { label: 'Plan', async render(state) {
    const d = await api('/glasshouse')
    const out = h('div', { class: 'card', hidden: true })
    return [head('Plan a crop'), h('div', { class: 'card' }, d.crops.length ? form([h('div', { class: 'row' }, field('Crop', select('crop', d.crops.map((c) => [c.id, c.name]), d.crops[0].id)), field('Plants wanted', input('wanted', { type: 'number', value: 200 })), field('Ready by', input('ready', { type: 'date', required: true })))], 'Work it out', async (v) => { const p = await api(`/plan?crop=${encodeURIComponent(v.crop)}&wanted=${Number(v.wanted)}&ready=${v.ready}`); out.hidden = false; swap(out, p.tooLate && badge(`too late: needed sowing by ${p.sow}`, 'bad'), h('p', {}, `Sow ${p.seeds} seeds (${p.trays} tray(s)) on ${p.sow}. Germinated by ${p.germinated}, pot on ${p.potOn}.`)) }) : 'Add crops first.'), out, h('h2', {}, 'Crops'), table(['Crop', 'Germinates', 'Pot on', 'Ready', 'Expected', 'Cells a tray'], d.crops.map((c) => tr([c.name, `${c.germ} d`, `${c.pot} d`, `${c.ready} d`, `${c.rate}%`, c.cells])), 'None.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Nursery'), form([field('Name', input('nursery', { value: state.data.nursery, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a crop'), form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Germinates, days', input('germ', { type: 'number', required: true })), field('Pot on, days', input('pot', { type: 'number', required: true })), field('Ready, days', input('ready', { type: 'number', required: true })), field('Expected %', input('rate', { type: 'number', value: 80 })), field('Cells a tray', input('cells', { type: 'number', value: 72 })))], 'Add crop', async (v) => { await api('/crops', 'POST', Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'name' ? x : Number(x)]))); await state.show() }), h('h3', {}, 'Add a bench'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Trays', input('trays', { type: 'number', value: 20 })))], 'Add bench', async (v) => { await api('/benches', 'POST', { name: v.name, trays: Number(v.trays) }); await state.show() })), await adminCards(state.show))]
  } },
}

async function available() {
  const a = await api('/public/available')
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, a.nursery), h('p', {}, 'Ready now:'), table(['Plant', 'Available'], a.plants.map((p) => tr([p.name, p.n])), 'Nothing ready just yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Greenhouse Log', screens, load: async () => { const s = await api('/settings'); return { title: s.nursery, ...s } } })
guard(() => (q.has('available') ? available() : app.show()))()
