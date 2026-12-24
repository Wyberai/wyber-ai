import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, when, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { clear: 'good', due: 'warn', retest: 'warn', adjusting: 'warn', closed: 'bad' }
const SVG = 'http://www.w3.org/2000/svg'
const svg = (tag, attrs) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e }
// Readings over time, with the safe band behind.
function chart(points, [low, high]) {
  const all = [...points, low, high], min = Math.min(...all), max = Math.max(...all), span = max - min || 1
  const y = (v) => 56 - (v - min) / span * 52
  const x = (i) => points.length === 1 ? 150 : i / (points.length - 1) * 296 + 2
  const s = svg('svg', { viewBox: '0 0 300 60', class: 'trend', role: 'img', 'aria-label': `Last ${points.length} readings` })
  s.append(svg('rect', { x: 0, width: 300, y: y(high), height: Math.max(2, y(low) - y(high)), class: 'band' }), svg('polyline', { points: points.map((p, i) => `${x(i)},${y(p)}`).join(' ') }), ...points.map((p, i) => svg('circle', { cx: x(i), cy: y(p), r: 3, class: p < low || p > high ? 'out' : '' })))
  return s
}
const chips = (readings, ranges) => h('div', { class: 'chips' }, Object.entries(ranges).map(([k, [lo, hi, unit]]) => h('span', { class: readings[k] == null ? '' : readings[k] < lo || readings[k] > hi ? 'out' : 'in' }, h('small', {}, k), h('b', {}, readings[k] == null ? '—' : readings[k] + ' ' + unit))))

async function open(state, id) {
  const t = await api('/tanks/' + id)
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const latest = t.history[0]
  const d = dialog(`${t.name} · ${t.litres.toLocaleString()} l`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(t.status, tone[t.status]), h('span', { class: 'muted' }, `tested every ${t.every_days} day(s)`), h('a', { href: '/?board=' + t.public_token, target: '_blank' }, 'Poolside board')),
    latest?.doses.length > 0 && [h('h3', {}, 'To do'), h('ul', { class: 'todo' }, latest.doses.map((x) => h('li', {}, h('span', {}, x.what, x.grams > 0 && h('b', {}, ` · ${x.grams >= 1000 ? (x.grams / 1000).toFixed(2) + ' kg' : x.grams + ' g'}`)), x.done_at ? h('small', {}, `done by ${x.done_by}`) : h('button', { onclick: guard(async () => { await api(`/doses/${x.id}/done`, 'POST', {}); await again() }) }, 'Done')))), h('p', { class: 'muted' }, 'Amounts are a guide. Follow the product label and retest.')],
    h('h3', {}, 'New test'), form([h('div', { class: 'row' }, Object.entries(t.ranges).map(([k, [lo, hi, unit]]) => field(`${k} ${unit} (${lo}–${hi})`, input(k, { type: 'number', step: '0.01', min: 0, required: true })))), field('Note', input('note'))], 'Record test', async (v) => { const r = await api(`/tanks/${id}/test`, 'POST', { readings: v, note: v.note }); toast(r.closed ? 'Closed: unsafe reading' : r.problems ? `${r.problems} out of range` : 'All clear'); await again() }),
    t.history.length > 0 && [h('h3', {}, 'Trends'), Object.entries(t.ranges).map(([k, range]) => h('div', {}, h('small', {}, k), chart(t.history.slice(0, 20).reverse().map((x) => x.readings[k]), range)))],
    h('h3', {}, 'Log'), table(['When', ...Object.keys(t.ranges), 'By', 'Note'], t.history.map((x) => tr([when(x.at), ...Object.keys(t.ranges).map((k) => x.readings[k]), x.who, x.note])), 'No tests yet.'),
    t.history.length > 0 && h('button', { onclick: () => downloadCsv(`water-${t.name}.csv`, [['date', ...Object.keys(t.ranges), 'who', 'note'], ...t.history.map((x) => [x.date, ...Object.keys(t.ranges).map((k) => x.readings[k]), x.who, x.note])]) }, 'Export log')))
}

const screens = {
  water: { label: 'Water', async render(state) {
    const rows = await api('/tanks')
    const add = () => { const d = dialog('New tank or pool', form([field('Name', input('name', { required: true })), field('Water', select('kind', [['pool', 'Swimming pool'], ['freshwater', 'Freshwater'], ['marine', 'Marine']], 'pool')), field('Litres', input('litres', { type: 'number', required: true })), field('Days between tests', input('every', { type: 'number', value: 1 }))], 'Add', async (v) => { await api('/tanks', 'POST', { ...v, litres: Number(v.litres), every: Number(v.every) }); d.close(); await state.show() })) }
    return [head('Water', state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New tank')), h('div', { class: 'tanks' }, rows.map((t) => h('button', { class: 'tank ' + t.status, onclick: guard(() => open(state, t.id)) }, h('div', { class: 'row' }, h('b', {}, t.name), badge(t.status, tone[t.status])), chips(t.last?.readings ?? {}, t.ranges), h('small', {}, t.last ? `Tested ${when(t.last.at)} · next ${t.next}` : 'Never tested'))))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Site'), form([field('Name', input('site', { value: state.data.site, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function board(token) {
  const b = await api('/public/board/' + token)
  swap(root, h('div', { class: 'page stack board' }, h('p', {}, b.site), h('h1', {}, b.name), h('div', { class: 'sign ' + (b.closed ? 'shut' : 'open') }, b.closed ? 'Closed' : 'Open'), chips(b.readings, b.ranges), h('p', { class: 'muted' }, b.at ? `Tested ${when(b.at)}` : 'Not tested yet')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Tankwatch', screens, load: async () => { const s = await api('/settings'); return { title: s.site, ...s } } })
guard(() => (q.has('board') ? board(q.get('board')) : app.show()))()
