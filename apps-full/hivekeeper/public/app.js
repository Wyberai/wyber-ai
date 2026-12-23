import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, downloadCsv, shell } from '/ui.js'

const root = $('#root')
const tone = { healthy: 'good', watch: 'warn', treat: 'bad', harvest: '' }
const kg = (g) => `${(g / 1000).toFixed(1)} kg`
const scale = (name, label) => field(label, select(name, [0, 1, 2, 3, 4, 5].map((n) => [n, `${n} of 5`]), 3))
const tick = (name, label, on) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name, checked: on ? true : null }), ' ' + label)

async function openHive(state, hid, today) {
  const v = await api('/hives/' + hid)
  const post = async (what, body) => { await api(`/hives/${hid}/${what}`, 'POST', body); d.close(); await state.show() }
  const d = dialog(`Hive ${v.code}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(v.state, tone[v.state]), v.why.map((w) => h('small', {}, w)), v.withheldUntil && badge('honey withheld to ' + v.withheldUntil, 'bad')),
    h('h3', {}, 'Inspect'), h('form', { class: 'stack', onsubmit: guard(async (e) => { e.preventDefault(); const f = new FormData(e.target); await post('inspect', { queen: f.has('queen'), cells: f.has('cells'), disease: f.has('disease'), brood: Number(f.get('brood')), stores: Number(f.get('stores')), mites: f.get('mites') === '' ? null : Number(f.get('mites')), note: f.get('note') }) }) }, h('div', { class: 'row' }, tick('queen', 'Queen or eggs seen', true), tick('cells', 'Queen cells'), tick('disease', 'Disease signs')), h('div', { class: 'row' }, scale('brood', 'Brood'), scale('stores', 'Stores'), field('Mites %', input('mites', { type: 'number', step: '0.1' }))), field('Note', input('note')), h('button', { class: 'primary' }, 'Save inspection')),
    h('details', {}, h('summary', {}, 'Record a treatment'), form([field('Product', input('product', { required: true })), h('div', { class: 'row' }, field('From', input('start', { type: 'date', value: today })), field('To', input('finish', { type: 'date', value: today })), field('Then withhold honey, days', input('withhold', { type: 'number', value: 14, required: true })))], 'Save', (x) => post('treat', { ...x, withhold: Number(x.withhold) }))),
    h('details', {}, h('summary', {}, 'Record a harvest'), form([field('Kilograms', input('kg', { type: 'number', step: '0.1', required: true }))], 'Save', (x) => post('harvest', { grams: Math.round(Number(x.kg) * 1000) }))),
    table(['Date', 'Brood', 'Stores', 'Mites', 'Note', 'By'], v.inspections.map((i) => tr([i.date, i.brood, i.stores, i.mites ?? '—', i.note, i.who])), 'Never inspected.'),
    state.me.role === 'owner' && h('button', { onclick: guard(async () => { if (!confirm(`Retire hive ${v.code}? Its records are kept.`)) return; await api(`/hives/${hid}/retire`, 'POST', {}); d.close(); await state.show() }) }, 'Retire hive')))
}

const screens = {
  yard: { label: 'Yard', async render(state) {
    const d = await api('/yard')
    const boss = state.me.role === 'owner'
    const addApiary = () => { const x = dialog('New apiary', form([field('Name', input('name', { required: true })), field('Where', input('place'))], 'Add', async (v) => { await api('/apiaries', 'POST', v); x.close(); await state.show() })) }
    const addHive = (a) => () => { const x = dialog('New hive at ' + a.name, form([h('div', { class: 'row' }, field('Hive code', input('code', { required: true })), field('Queen year', input('queenYear', { type: 'number' })))], 'Add', async (v) => { await api('/hives', 'POST', { apiary: a.id, code: v.code, queenYear: v.queenYear ? Number(v.queenYear) : null }); x.close(); await state.show() })) }
    return [head('Yard', boss && h('button', { class: 'primary', onclick: addApiary }, 'New apiary')), d.apiaries.map((a) => h('section', { class: 'stack' }, h('div', { class: 'row' }, h('h2', {}, a.name), h('small', {}, a.place), h('button', { onclick: addHive(a) }, 'Add hive')), h('div', { class: 'comb' }, a.hives.map((x) => h('button', { class: `cell ${x.state}${x.overdue ? ' overdue' : ''}`, onclick: guard(() => openHive(state, x.id, d.today)) }, h('b', {}, x.code), h('span', {}, x.state), h('small', {}, x.overdue ? 'overdue' : x.due === d.today ? 'check today' : 'check ' + x.due.slice(5)), x.honey > 0 && h('small', {}, kg(x.honey))))))), !d.apiaries.length && h('p', { class: 'muted' }, 'Add your first apiary.')]
  } },
  records: { label: 'Records', async render() {
    const r = await api('/records')
    return [head('Records', h('button', { onclick: () => downloadCsv('treatments.csv', [['hive', 'product', 'from', 'to', 'clear'], ...r.treatments.map((t) => [t.code, t.product, t.start, t.finish, t.clear])]) }, 'Treatments CSV'), h('button', { onclick: () => downloadCsv('harvests.csv', [['lot', 'hive', 'date', 'kg'], ...r.harvests.map((t) => [t.lot, t.code, t.date, t.grams / 1000])]) }, 'Harvests CSV')), h('h2', {}, 'Treatments'), table(['Hive', 'Product', 'From', 'To', 'Honey clear from'], r.treatments.map((t) => tr([t.code, t.product, t.start, t.finish, t.clear])), 'None.'), h('h2', {}, 'Harvests'), table(['Lot', 'Hive', 'Date', 'Weight'], r.harvests.map((t) => tr([t.lot, t.code, t.date, kg(t.grams)])), 'None.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Keeper'), form([field('Name', input('keeper', { value: state.data.keeper, required: true })), field('Treat at mites %', input('mites', { type: 'number', step: '0.1', value: state.data.mites })), field('Days between checks', input('interval', { type: 'number', value: state.data.interval }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Hivekeeper', screens, load: async () => { const s = await api('/settings'); return { title: s.keeper, ...s } } })
guard(() => app.show())()
