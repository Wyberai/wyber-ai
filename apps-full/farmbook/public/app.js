import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const FAMILIES = ['cereal', 'brassica', 'legume', 'potato', 'root', 'grass', 'allium']
const today = () => new Date().toLocaleDateString('en-CA')

async function open(state, id) {
  const f = await api('/fields/' + id)
  const now = f.history.find((c) => !c.harvested)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const send = async (path, body) => { await api(path, 'POST', body); await again() }
  const sowForm = () => form([h('div', { class: 'row' }, field('Crop', input('crop', { required: true })), field('Family', select('family', FAMILIES.map((x) => [x, x]), 'cereal')), field('Sown', input('sown', { type: 'date', value: today() })))], 'Sow', async (v) => {
    try { await send(`/fields/${id}/sow`, v) } catch (e) { if (!/years between/.test(e.message) || !confirm(e.message + ' Sow anyway?')) throw e; await send(`/fields/${id}/sow`, { ...v, anyway: true }) }
  })
  const d = dialog(`${f.name} · ${f.hectares} ha`, h('div', { class: 'stack' }, h('p', { class: 'muted' }, f.soil),
    now ? [h('p', {}, h('b', {}, now.crop), ` sown ${now.sown}. `, !!now.clearFrom && badge('no harvest before ' + now.clearFrom, now.clearFrom > today() ? 'bad' : 'good')),
      h('details', {}, h('summary', {}, 'Record a spray'), form([h('div', { class: 'row' }, field('Product', input('product', { required: true })), field('Rate', input('rate', { required: true, placeholder: '1.5 L/ha' }))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: today(), max: today() })), field('Days before harvest', input('waitDays', { type: 'number', value: 14 })), field('Wind km/h', input('wind', { type: 'number', required: true })))], 'Save spray record', (v) => send(`/crops/${now.id}/spray`, { ...v, waitDays: Number(v.waitDays), wind: Number(v.wind) }))),
      h('details', {}, h('summary', {}, 'Add a cost'), form([h('div', { class: 'row' }, field('What', input('what', { required: true })), field('Amount', input('amount', { type: 'number', step: '0.01', required: true })))], 'Add', (v) => send(`/crops/${now.id}/cost`, { what: v.what, amount: toCents(v.amount) }))),
      boss && h('details', {}, h('summary', {}, 'Harvest'), form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: today() })), field('Tonnes', input('tonnes', { type: 'number', step: '0.01', required: true })), field('Price a tonne', input('price', { type: 'number', step: '0.01', required: true })))], 'Record harvest', (v) => send(`/crops/${now.id}/harvest`, { date: v.date, tonnes: Number(v.tonnes), price: toCents(v.price) })))] : [h('p', {}, 'Nothing growing.'), sowForm()],
    h('h3', {}, 'Rotation'), table(['Crop', 'Sown', 'Harvested', 't/ha', 'Margin'], f.history.map((c) => tr([c.crop, c.sown, c.harvested ?? 'growing', c.yieldPerHa ?? '—', c.margin == null ? '—' : cash(c.margin)])), 'No history.'),
    h('h3', {}, 'Spray records'), table(['Date', 'Crop', 'Product', 'Rate', 'Wait', 'Wind', 'By'], f.sprays.map((s) => tr([s.date, s.crop, s.product, s.rate, s.wait_days + ' d', s.wind, s.operator])), 'None.'),
    f.sprays.length > 0 && h('button', { onclick: () => downloadCsv(`sprays-${f.name}.csv`, [['date', 'crop', 'product', 'rate', 'wait days', 'wind', 'operator'], ...f.sprays.map((s) => [s.date, s.crop, s.product, s.rate, s.wait_days, s.wind, s.operator])]) }, 'Export spray records')))
}

const screens = {
  fields: { label: 'Fields', async render(state) {
    const rows = await api('/fields')
    const add = () => { const d = dialog('New field', form([field('Name', input('name', { required: true })), field('Hectares', input('hectares', { type: 'number', step: '0.01', required: true })), field('Soil', input('soil'))], 'Add', async (v) => { await api('/fields', 'POST', { ...v, hectares: Number(v.hectares) }); d.close(); await state.show() })) }
    return [head('Fields', state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New field')), h('div', { class: 'patchwork' }, rows.map((f) => h('button', { class: 'plot ' + (f.crop?.family ?? 'fallow'), style: `grid-column: span ${f.hectares > 7 ? 2 : 1}`, onclick: guard(() => open(state, f.id)) }, h('b', {}, f.name), h('span', {}, f.crop ? f.crop.crop : 'fallow'), h('small', {}, `${f.hectares} ha${f.openTasks ? ` · ${f.openTasks} jobs` : ''}`))))]
  } },
  jobs: { label: 'Jobs', async render(state) {
    const [rows, fields] = await Promise.all([api('/tasks'), api('/fields')])
    const step = (t) => { const next = { planned: 'ready', ready: 'under way', 'under way': 'logged' }[t.state]; return next && h('button', { onclick: guard(async () => { const body = { state: next }; if (next === 'under way' && t.dry) { if (!confirm('Is the ground dry enough?')) return; body.dryToday = true } await api(`/tasks/${t.id}/move`, 'POST', body); await state.show() }) }, { ready: 'Ready', 'under way': 'Start', logged: 'Log done' }[next]) }
    return [head('Jobs'), table(['Due', 'Field', 'Job', 'State', ''], rows.map((t) => tr([badge(t.due, t.late ? 'bad' : ''), t.field, t.title + (t.dry ? ' · dry ground' : ''), t.state === 'logged' ? `done ${t.done_on} by ${t.done_by}` : t.state, step(t)])), 'No jobs planned.'), fields.length > 0 && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Field', select('fieldId', fields.map((f) => [f.id, f.name]), fields[0].id)), field('Job', input('title', { required: true })), field('Due', input('due', { type: 'date', value: today() }))), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'dry' }), 'Needs dry ground')], 'Plan job', async (v) => { await api('/tasks', 'POST', v); toast('Planned'); await state.show() }))]
  } },
  seasons: { label: 'Seasons', owner: true, async render() {
    const rows = await api('/seasons')
    return [head('Seasons'), table(['Year', 'Field', 'Crop', 'Tonnes', 't/ha', 'Costs', 'Income', 'Margin'], rows.map((s) => tr([s.year, s.field, s.crop, s.tonnes, s.yieldPerHa, cash(s.spent), cash(s.income), badge(cash(s.margin), s.margin >= 0 ? 'good' : 'bad')])), 'Figures appear after the first harvest.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Farm'), form([field('Name', input('farm', { value: state.data.farm, required: true })), field('Years before the same crop family again', input('gap', { type: 'number', value: state.data.gap })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Farmbook', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.farm, ...s } } })
guard(app.show)()
