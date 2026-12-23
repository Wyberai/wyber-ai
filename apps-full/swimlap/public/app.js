import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge, bars, downloadCsv } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const water = () => h('div', { class: 'pool' }, h('i'), h('i'), h('span', {}, '🏊'))
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const tone = { planned: '', 'in pool': 'warn', swum: 'good' }

const tabs = {
  pool: { label: 'Pool', icon: '🏊', async render(state) {
    const d = await api('/swims')
    const post = (path, body = {}) => guard(async () => { await send(path, 'POST', body); await state.show() })
    const live = d.swims.find((s) => s.stage === 'in pool')
    if (!live) {
      const planned = d.swims.filter((s) => s.stage === 'planned')
      return [water(), sheet('Get in', form([field('Pool length, metres', input('pool', { type: 'number', value: d.swims[0]?.pool ?? 25, min: 15, max: 100 }))], 'Start swimming', async (v) => { await api('/swims', 'POST', { pool: Number(v.pool) }); await state.show() })), sheet('Plan one', form([field('Date', input('date', { type: 'date', min: d.today, required: true }))], 'Plan', async (v) => { await api('/swims', 'POST', { date: v.date, pool: d.swims[0]?.pool ?? 25 }); await state.show() })), ...planned.map((s) => h('div', { class: 'card row between' }, h('span', {}, `Planned ${s.date}`), s.date <= d.today && h('button', { onclick: post(`/swims/${s.id}/start`) }, 'Start')))]
    }
    const stroke = select('stroke', d.strokes.map((x) => [x, x]), state.stroke ?? 'freestyle')
    return [water(), h('p', { class: 'huge' }, `${live.metres} m`), h('p', { class: 'muted centre' }, `${live.pool} m pool${live.pace ? ` · ${clock(live.pace)} per 100` : ''}`), sheet('Add a set', field('Stroke', stroke), form([field('Time for it, seconds (optional)', input('seconds', { type: 'number', min: 8 })), h('div', { class: 'row' }, [2, 4, 8, 16].map((n) => h('button', { type: 'button', onclick: (e) => { e.target.form.lengths.value = n } }, `${n}`))), field('Lengths', input('lengths', { type: 'number', min: 1, max: 400, value: 4 }))], 'Log set', async (v) => { state.stroke = stroke.value; await post(`/swims/${live.id}/rep`, { stroke: stroke.value, lengths: v.lengths, seconds: v.seconds })() })), ...live.reps.map((r) => h('div', { class: 'card row between' }, h('span', {}, `${r.lengths * live.pool} m ${r.stroke}${r.seconds ? ` in ${clock(r.seconds)}` : ''}`), h('button', { class: 'ghost', 'aria-label': 'Remove set', onclick: guard(async () => { await api(`/reps_/${r.id}`, 'DELETE'); await state.show() }) }, '✕'))), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post(`/swims/${live.id}/finish`) }, 'Out of the pool'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this swim?')) { await api(`/swims/${live.id}`, 'DELETE'); await state.show() } }) }, 'Delete swim'))]
  } },
  log: { label: 'Log', icon: '📒', async render(state) {
    const d = await api('/swims')
    return [...d.swims.filter((s) => s.stage !== 'in pool').map((s) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${s.date} · ${s.metres} m`), badge(s.stage, tone[s.stage])), h('p', { class: 'muted' }, [...new Set(s.reps.map((r) => r.stroke))].join(', ') || 'No sets yet'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this swim?')) { await api(`/swims/${s.id}`, 'DELETE'); await state.show() } }) }, 'Delete'))), h('button', { onclick: guard(async () => downloadCsv('swims.csv', (await api('/export')).rows)) }, 'Download my swims')]
  } },
  bests: { label: 'Bests', icon: '🏅', async render(state) {
    const d = await api('/swims')
    const thisWeek = d.weeks.at(-1).value
    return [d.goal > 0 && ring(Math.min(thisWeek, d.goal), d.goal, `of ${d.goal} m this week`), bars('Metres by week', d.weeks), sheet('Freestyle bests', d.bests.length ? d.bests.map((b) => h('p', {}, `${b.metres} m in ${clock(b.seconds)} · ${b.pool} m pool · ${b.date}`)) : h('p', {}, 'Time a set to start your bests.')), sheet('Weekly goal', form([field('Metres a week', input('metres', { type: 'number', value: d.goal || 2000 }))], 'Set goal', async (v) => { await api('/goal', 'POST', { metres: Number(v.metres) }); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Swimlap', tabs }).show()
