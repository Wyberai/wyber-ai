import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge, stat, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const tone = { low: 'bad', high: 'warn', 'in range': 'good' }
const mmol = (t) => (t / 10).toFixed(1)
const contexts = ['fasting', 'before meal', 'after meal', 'bedtime', 'other'].map((c) => [c, c])
const figures = (s) => h('div', { class: 'stats' }, stat('In range', s.count ? `${s.inRange}%` : '-'), stat('Average', s.average === null ? '-' : mmol(s.average)), stat('Lows', s.lows), stat('Highs', s.highs))
const row = (r, extra) => h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', { class: 'value' }, mmol(r.tenths)), badge(r.band, tone[r.band])), h('p', { class: 'muted' }, `${r.date} ${r.time} · ${r.context}${r.note ? ' · ' + r.note : ''}${r.reviewed ? ' · reviewed' : ''}`), extra)
// A dot per reading over two weeks, against the lowest target line.
const chart = (days) => h('div', { class: 'dots', role: 'img', 'aria-label': 'Readings over the last 14 days' }, days.map((d) => h('div', {}, d.readings.map((r) => h('i', { class: r.band === 'in range' ? 'ok' : r.band, style: `bottom:${Math.min(96, (r.tenths / 160) * 100)}%` })), h('small', {}, d.date.slice(8)))))

async function clinicPage(token, given) {
  const d = given ?? await api('/public/clinic/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.who} · for ${d.label}`)), h('main', { class: 'stack' }, h('p', { class: 'muted' }, `Link ends ${d.ends}. Targets ${mmol(d.targets.low)} to ${mmol(d.targets.highBefore)} before meals, to ${mmol(d.targets.highAfter)} after.`), h('h2', {}, 'Last 7 days'), figures(d.week), h('h2', {}, 'Last 30 days'), figures(d.month), h('button', { class: 'primary', onclick: guard(async () => clinicPage(token, await api(`/public/clinic/${token}/reviewed`, 'POST', {}))) }, 'Mark as reviewed'), d.readings.map((r) => row(r)))))
}

const tabs = {
  log: { label: 'Log', icon: '🩸', async render(state) {
    const d = await api('/readings')
    const now = new Date().toTimeString().slice(0, 5)
    return [h('div', { class: 'drop' }, h('i')), state.warn && sheet('', h('p', { class: 'error' }, state.warn)), sheet('New reading', form([field(`Reading (${d.unit})`, input('value', { type: 'number', step: '0.1', min: 0.5, max: 40, required: true, inputmode: 'decimal' })), field('When', select('context', contexts, state.context ?? 'fasting')), field('Time', input('time', { type: 'time', value: now })), field('Note', input('note'))], 'Save reading', async (v) => { state.context = v.context; const tenths = Math.round(Number(v.value) * 10); await send('/readings', 'POST', { tenths, context: v.context, time: v.time, note: v.note }); state.warn = tenths < d.targets.low ? 'That is low. Follow the plan your nurse gave you now, and check again. If you feel very unwell, call emergency services.' : ''; await state.show() })), ...d.readings.slice(0, 6).map((r) => row(r, state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this reading?')) { await api(`/readings/${r.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))]
  } },
  trend: { label: 'Trend', icon: '📈', async render() {
    const d = await api('/readings')
    return [h('h2', {}, 'Last 7 days'), figures(d.week), sheet('Two weeks', chart(d.daily)), h('h2', {}, 'Last 30 days'), figures(d.month), h('button', { onclick: guard(async () => downloadCsv('glucose.csv', (await api('/export')).rows)) }, 'Download for the clinic')]
  } },
  care: { label: 'Care', icon: '🩺', async render(state) {
    const d = await api('/readings')
    if (state.me.role !== 'owner') return [sheet('', h('p', {}, 'Targets and clinic links are set by the person whose readings these are.'))]
    return [sheet('Target ranges', h('p', { class: 'muted' }, 'Set these with your nurse.'), form([field('Low below', input('low', { type: 'number', step: '0.1', value: mmol(d.targets.low) })), field('High before meals above', input('highBefore', { type: 'number', step: '0.1', value: mmol(d.targets.highBefore) })), field('High after meals above', input('highAfter', { type: 'number', step: '0.1', value: mmol(d.targets.highAfter) }))], 'Save targets', async (v) => { await api('/targets', 'POST', Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Math.round(Number(x) * 10)]))); await state.show() })), sheet('Clinic link', d.links.map((l) => h('div', { class: 'row between' }, h('a', { href: `/?clinic=${l.token}`, target: '_blank' }, `${l.label}, until ${l.ends}`), h('button', { class: 'ghost', onclick: guard(async () => { await api(`/links/${l.token}`, 'DELETE'); await state.show() }) }, 'Withdraw'))), form([field('Who is it for', input('label', { required: true })), field('Days', input('days', { type: 'number', value: 30 }))], 'Make link', async (v) => { await api('/links', 'POST', v); await state.show() }))]
  } },
}

const token = new URLSearchParams(location.search).get('clinic')
if (token) guard(() => clinicPage(token))()
else phone({ root, appName: 'Glucose Notes', tabs }).show()
