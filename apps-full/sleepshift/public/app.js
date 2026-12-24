import { $, h, api, field, input, select, form, toast } from '/kit.js'
import { badge, bars } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const moon = () => h('div', { class: 'sky' }, h('span', {}, '🌙'), h('i'), h('i'), h('i'), h('i'))
const hours = (m) => `${Math.floor(m / 60)} h ${m % 60} m`
const label = (s) => (s ? (s.kind === 'off' ? 'Day off' : `${s.kind} ${s.start}–${s.end_}`) : 'No shift set')

const tabs = {
  tonight: { label: 'Tonight', icon: '🌙', async render(state) {
    const d = await api('/rest'), n = d.nights[0]
    return [moon(), sheet('', h('p', { class: 'muted' }, label(n.shift)), h('p', { class: 'window' }, `${n.plan.from} → ${n.plan.to}`), h('p', {}, n.plan.tip)), d.warning && sheet('', h('p', { class: 'error' }, d.warning)), sheet('How did you sleep?', h('p', { class: 'muted' }, n.slept === null ? `Debt this week: ${hours(d.debt)}` : `Recorded ${hours(n.slept)}. Debt this week: ${hours(d.debt)}`), form([field('Hours slept', input('hours', { type: 'number', step: '0.25', min: 0, max: 16, required: true })), field('How good', select('quality', [[1, 'Awful'], [2, 'Poor'], [3, 'All right'], [4, 'Good'], [5, 'Great']], 3))], 'Record', async (v) => { await send('/sleeps', 'POST', { minutes: Math.round(Number(v.hours) * 60), quality: Number(v.quality) }); toast('Recorded'); await state.show() })), h('p', { class: 'muted' }, 'A planning aid, not medical advice.')]
  } },
  rota: { label: 'Rota', icon: '🗓', async render(state) {
    const d = await api('/rest')
    return [sheet('Set shifts', form([field('From', input('date', { type: 'date', value: d.today })), field('Shift', select('kind', [['early', 'Early'], ['late', 'Late'], ['night', 'Night'], ['day', 'Day'], ['off', 'Off']], 'early')), field('For how many days', input('days', { type: 'number', value: 1, min: 1, max: 14 })), h('div', { class: 'row' }, field('Starts (if unusual)', input('start', { type: 'time' })), field('Ends', input('end', { type: 'time' })))], 'Save', async (v) => { await api('/shifts', 'POST', { ...v, days: Number(v.days) }); await state.show() })), ...d.nights.map((n) => sheet('', h('div', { class: 'row between' }, h('strong', {}, n.date), badge(n.shift?.kind ?? 'not set', n.shift?.kind === 'night' ? 'warn' : '')), h('p', { class: 'muted' }, `Sleep ${n.plan.from} to ${n.plan.to}`)))]
  } },
  week: { label: 'Week', icon: '📊', async render(state) {
    const d = await api('/rest')
    return [bars('Hours slept', d.past.map((n) => ({ name: n.date.slice(5), value: n.slept === null ? 0 : Math.round(n.slept / 6) / 10 }))), ...d.past.filter((n) => n.slept !== null).reverse().map((n) => sheet('', h('div', { class: 'row between' }, h('span', {}, `${n.date} · ${hours(n.slept)}`), badge(n.stage, n.stage === 'short' ? 'bad' : 'good')))), sheet('Sleep you need', form([field('Hours', input('hours', { type: 'number', step: '0.25', value: d.want / 60, min: 5, max: 11 }))], 'Save', async (v) => { await api('/want', 'POST', { minutes: Math.round(Number(v.hours) * 60) }); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Sleepshift', tabs }).show()
