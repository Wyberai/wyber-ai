import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { stacked: 'good', held: 'warn', gone: 'bad', collected: 'good', lapsed: 'bad', released: 'bad' }
const saw = () => h('div', { class: 'mill' }, h('i'), h('b'))
const size = (s) => `${s.length} × ${s.width} × ${s.thick} mm`
const stackCard = (s, currency, ...more) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, s.species), badge(s.stage, tone[s.stage])), h('small', {}, `${s.code} · ${size(s)}`), h('p', {}, `${s.from}, ${s.year}`), h('small', {}, `${s.nails ? 'May hold nails' : 'No metal'} · ${s.treated}`), h('b', {}, `${money(s.each, currency)} a board · ${s.free} free`), ...more)

async function yardPage() {
  const d = await api('/public/yard')
  const basket = new Map()
  const side = h('div', { class: 'card stack' })
  const draw = () => { const items = [...basket.values()]; swap(side, h('h2', {}, 'Put aside'), items.map((b) => h('div', { class: 'row' }, h('span', {}, `${b.qty} × ${b.s.code} ${b.s.species}`), h('button', { onclick: () => { basket.delete(b.s.id); draw() } }, '×'))), items.length ? form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Collect or deliver?', input('delivery', { value: 'Collect' }))], `Hold ${d.holdDays} days · ${money(items.reduce((n, b) => n + b.qty * b.s.each, 0), d.currency)}`, async (v) => { const r = await api('/public/hold', 'POST', { ...v, items: items.map((b) => ({ stack: b.s.id, qty: b.qty })) }); location.search = '?hold=' + r.token }) : h('small', {}, 'Add boards or use a cut list.')) }
  const add = (s, qty = 1) => { const now = basket.get(s.id)?.qty ?? 0; basket.set(s.id, { s, qty: Math.min(s.free, now + qty) }); draw() }
  const cuts = []
  const list = h('div', { class: 'stack' })
  const cutForm = form([h('div', { class: 'row' }, field('Length mm', input('length', { type: 'number', value: 900 })), field('Width mm', input('width', { type: 'number', value: 100 })), field('Thick mm', input('thick', { type: 'number', value: 20 })), field('How many', input('qty', { type: 'number', value: 4 })))], 'Add cut', async (v) => { cuts.push({ length: Number(v.length), width: Number(v.width), thick: Number(v.thick), qty: Number(v.qty) }); const p = await api('/public/plan', 'POST', { cuts }); swap(list, h('b', {}, cuts.map((c) => `${c.qty} of ${c.length}×${c.width}×${c.thick}`).join(', ')), p.boards.map((b) => h('small', {}, `${b.code} ${b.species}: cut ${b.cuts.join(' + ')}, offcut ${b.offcut} mm`)), p.missing.length > 0 && h('small', {}, `${p.missing.length} cuts we cannot supply`), p.boards.length > 0 && h('button', { class: 'primary', onclick: () => { basket.clear(); for (const b of p.boards) add(d.stacks.find((s) => s.id === b.stack)); toast(`${p.boards.length} boards added`) } }, `Add these boards, ${money(p.total, d.currency)}`), h('button', { onclick: () => { cuts.length = 0; swap(list) } }, 'Start again')) })
  draw()
  swap(root, h('div', { class: 'page stack' }, saw(), h('h1', {}, d.yard), h('p', {}, 'Salvaged boards with a history.'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Cut list'), cutForm, list), side), h('div', { class: 'yard' }, d.stacks.map((s) => stackCard(s, d.currency, h('button', { disabled: !s.free, onclick: () => add(s) }, 'Add one'))))))
}
async function holdPage(token, given) {
  const d = given ?? await api('/public/hold/' + token)
  swap(root, h('div', { class: 'page stack' }, saw(), h('div', { class: 'card stack' }, h('p', {}, d.yard), h('h1', {}, d.ref), badge(d.state, tone[d.state]), d.lines.map((l) => h('div', {}, h('b', {}, `${l.qty} × ${l.species} ${size(l)}`), h('p', {}, `${l.from_}${l.nails ? '. Check for nails before you saw.' : ''}`))), h('h2', {}, money(d.total, d.currency)), d.state === 'held' && h('div', { class: 'stack' }, h('small', {}, `Held until ${new Date(d.until).toLocaleDateString()}. Pay when you collect.`), h('button', { onclick: guard(async () => { if (confirm('Release the boards?')) await holdPage(token, await api(`/public/hold/${token}/release`, 'POST', {})) }) }, 'Release')))))
}

const screens = {
  yard: { label: 'Yard', async render(state) {
    const d = await api('/yard')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const count = (s) => () => { const n = input('count', { type: 'number', value: s.count, min: s.held }); const x = dialog(`Count ${s.code}`, form([field('Boards in the stack', n)], 'Save', async () => { await post(`/stacks/${s.id}/count`, { count: Number(n.value) }); x.close() })) }
    return [head('Yard', h('a', { href: '/?yard', target: '_blank' }, 'Public page')), stat('Collected to date', money(d.takings, d.currency)), h('div', { class: 'card' }, h('h2', {}, 'Holds'), table(['Ref', 'Name', 'Boards', 'Total', 'State', ''], d.holds.map((x) => tr([x.ref, x.name, x.lines.map((l) => `${l.qty}× ${l.code}`).join(', '), money(x.total, d.currency), badge(x.state, tone[x.state]), x.state === 'held' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post(`/holds/${x.id}/collected`)) }, 'Collected'), h('button', { onclick: guard(() => post(`/holds/${x.id}/release`)) }, 'Release')) : ''])), 'No holds.')), h('div', { class: 'yard' }, d.stacks.map((s) => stackCard(s, d.currency, h('small', {}, `${s.count} in stack, ${s.held} held`), h('button', { onclick: count(s) }, 'Count'))))]
  } },
  add: { label: 'New stack', async render(state) {
    return [head('New stack'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Species', input('species', { required: true })), field('Where it came from', input('from', { required: true })), field('Year', input('year', { type: 'number', value: 1900 }))), h('div', { class: 'row' }, field('Length mm', input('length', { type: 'number', value: 2400 })), field('Width mm', input('width', { type: 'number', value: 150 })), field('Thick mm', input('thick', { type: 'number', value: 22 })), field('How many', input('count', { type: 'number', value: 10 }))), h('div', { class: 'row' }, field('Price per metre', input('per_metre', { type: 'number', step: '0.01', required: true })), field('Treatment', input('treated', { value: 'Untreated' })), h('label', { class: 'row' }, input('nails', { type: 'checkbox' }), 'May hold nails'))], 'Stack it', async (v) => { await api('/stacks', 'POST', { ...v, year: Number(v.year), length: Number(v.length), width: Number(v.width), thick: Number(v.thick), count: Number(v.count), per_metre: toCents(v.per_metre), nails: !!v.nails }); state.view = 'yard'; await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Yard'), form([field('Name', input('yard', { value: s.yard, required: true })), h('div', { class: 'row' }, field('Hold for, days', input('holdDays', { type: 'number', value: s.holdDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Reuse Timber', screens, load: async () => { const s = await api('/settings'); return { title: s.yard, ...s } } })
guard(() => (q.has('yard') ? yardPage() : q.has('hold') ? holdPage(q.get('hold')) : app.show()))()
