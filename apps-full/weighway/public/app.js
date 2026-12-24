import { $, h, api, field, input, form, toast } from '/kit.js'
import { guard, badge, stat, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const kg = (g) => (g === null ? '-' : (g / 1000).toFixed(1))
const svg = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e }
const scales = () => h('div', { class: 'balance', 'aria-hidden': 'true' }, h('div', { class: 'beam' }, h('i'), h('i')), h('b'))

function chart(d) {
  if (d.points.length < 2) return sheet('', h('p', {}, 'Two weigh-ins draw the first line.'))
  const first = Date.parse(d.points[0].date), span = Date.parse(d.points.at(-1).date) - first || 1
  const all = d.points.flatMap((p) => [p.grams, p.trend]).concat(d.goal ? [d.goal] : [])
  const lo = Math.min(...all) - 300, hi = Math.max(...all) + 300
  const x = (date) => 8 + ((Date.parse(date) - first) / span) * 304, y = (g) => 152 - ((g - lo) / (hi - lo)) * 144
  const g = svg('svg', { viewBox: '0 0 320 160', class: 'graph', role: 'img', 'aria-label': `Trend ${kg(d.trend)} kg` })
  if (d.goal) g.append(svg('line', { x1: 8, x2: 312, y1: y(d.goal), y2: y(d.goal), class: 'goal' }))
  for (const p of d.points) g.append(svg('circle', { cx: x(p.date), cy: y(p.grams), r: 2.6, class: 'dot' }))
  g.append(svg('polyline', { points: d.points.map((p) => `${x(p.date)},${y(p.trend)}`).join(' '), class: 'line', pathLength: 1 }))
  return sheet('', g, h('p', { class: 'muted' }, 'Dots are readings; the line is your trend.'))
}

const tabs = {
  today: { label: 'Today', icon: '⚖️', async render(state) {
    const d = await api('/home')
    return [scales(), h('p', { class: 'huge' }, `${kg(d.trend)} kg`), h('p', { class: 'muted centre' }, d.weekly === null ? 'A week of readings shows your rate.' : `${d.weekly > 0 ? '+' : ''}${kg(d.weekly)} kg a week`), sheet('Weigh in', form([field('Weight, kg', input('kg', { type: 'number', step: '0.1', required: true })), field('Date', input('date', { type: 'date', value: d.today, max: d.today })), field('Note (optional)', input('note'))], 'Save', async (v) => { await send('/weighs', 'POST', v); toast('Saved'); await state.show() })), chart(d), sheet('Last two weeks', h('div', { class: 'days' }, d.fortnight.map((x) => h('span', { class: x.stage, title: `${x.date} ${x.stage}`, 'aria-label': `${x.date} ${x.stage}` }))))]
  } },
  goal: { label: 'Goal', icon: '🎯', async render(state) {
    const d = await api('/home')
    return [h('div', { class: 'stats' }, stat('Trend kg', kg(d.trend)), stat('Goal kg', kg(d.goal))), d.reached && badge('At your goal', 'good'), d.eta && h('p', {}, `At this rate, around ${d.eta}.`), sheet('Set a goal', form([field('Goal, kg (blank to clear)', input('kg', { type: 'number', step: '0.1', value: d.goal ? d.goal / 1000 : '' }))], 'Save goal', async (v) => { await api('/goal', 'POST', v); await state.show() })), sheet('', h('p', { class: 'muted' }, 'Weight moves for many reasons. For health advice, ask a clinician.'))]
  } },
  log: { label: 'History', icon: '📜', async render(state) {
    const d = await api('/home')
    return [...[...d.points].reverse().slice(0, 30).map((p) => h('div', { class: 'card row between' }, h('span', {}, `${p.date} · ${kg(p.grams)} kg · trend ${kg(p.trend)}${p.note ? ` · ${p.note}` : ''}`), h('button', { class: 'ghost', 'aria-label': `Delete ${p.date}`, onclick: guard(async () => { if (confirm('Delete this reading?')) { await api(`/weighs/${p.date}`, 'DELETE'); await state.show() } }) }, '✕'))), h('button', { onclick: guard(async () => downloadCsv('weight.csv', (await api('/export')).rows)) }, 'Download my readings')]
  } },
}

phone({ root: $('#root'), appName: 'Weighway', tabs }).show()
