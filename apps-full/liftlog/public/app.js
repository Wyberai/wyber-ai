import { $, h, api, toast, dialog, field, input, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const kg = (g) => `${+(g / 1000).toFixed(2)} kg`
const sets = (list) => list.map((s) => `${kg(s.grams)} × ${s.reps}`).join(', ')
const tone = { planned: '', 'warming up': 'warn', done: 'good' }

const tabs = {
  train: { label: 'Train', icon: '🏋', async render(state) {
    const d = await api('/today')
    const w = d.workout
    if (!w) return [h('div', { class: 'bell' }, '🏋'), ...d.routines.map((r) => sheet(r.name, h('p', { class: 'muted' }, r.moves.join(' · ')), h('button', { class: 'primary', onclick: guard(async () => { await api('/start', 'POST', { routine: r.id }); await state.show() }) }, `Start ${r.name}`)))]
    const add = (m) => () => { const prior = m.sets.at(-1) ?? m.last?.sets.at(-1); const x = dialog(m.exercise, form([h('div', { class: 'row' }, field('Weight, kg', input('kg', { type: 'number', step: '0.25', min: 0, value: prior ? prior.grams / 1000 : 20 })), field('Reps', input('reps', { type: 'number', min: 1, value: prior?.reps ?? 8 }))), h('label', { class: 'row' }, input('warmup', { type: 'checkbox' }), 'Warm-up set')], 'Log set', async (v) => { const r = await send('/sets', 'POST', { exercise: m.exercise, grams: Math.round(Number(v.kg) * 1000), reps: Number(v.reps), warmup: !!v.warmup }); x.close(); if (r.record) toast('New personal best 🎉'); await state.show() })) }
    const other = () => { const x = dialog('Another exercise', form([field('Exercise', input('exercise', { required: true })), h('div', { class: 'row' }, field('Weight, kg', input('kg', { type: 'number', step: '0.25', value: 20 })), field('Reps', input('reps', { type: 'number', value: 8 })))], 'Log set', async (v) => { await send('/sets', 'POST', { exercise: v.exercise, grams: Math.round(Number(v.kg) * 1000), reps: Number(v.reps) }); x.close(); await state.show() })) }
    return [h('h2', {}, `${w.name}, ${w.date}`), ...w.moves.map((m) => sheet('', h('div', { class: 'row between' }, h('h2', {}, m.exercise), badge(m.stage, tone[m.stage])), m.last && h('p', { class: 'muted' }, `Last time: ${sets(m.last.sets) || 'warm-up only'}`), m.record > 0 && h('p', { class: 'muted' }, `Best one rep: ${kg(m.record)}`), h('div', { class: 'row' }, m.sets.map((s) => h('button', { class: 'plate' + (s.warmup ? ' warm' : ''), title: 'Remove', onclick: guard(async () => { await api(`/sets/${s.id}`, 'DELETE'); await state.show() }) }, `${kg(s.grams)} × ${s.reps}`))), h('button', { class: 'primary', onclick: add(m) }, 'Add set'))), h('button', { onclick: other }, 'Another exercise'), h('button', { class: 'primary', onclick: guard(async () => { await api('/finish', 'POST', {}); await state.show() }) }, 'Finish workout')]
  } },
  progress: { label: 'Progress', icon: '📈', async render() {
    const d = await api('/today')
    return [sheet('Personal bests', d.records.map((r) => h('div', { class: 'row between' }, h('span', {}, r.exercise), h('strong', {}, kg(r.best)))), !d.records.length && h('p', { class: 'muted' }, 'Log a working set to see it here.')), sheet('Past workouts', d.history.map((w) => h('div', { class: 'row between' }, h('span', {}, `${w.date} ${w.name}`), h('span', { class: 'muted' }, `${w.sets} sets, ${kg(w.volume)}`))), !d.history.length && h('p', { class: 'muted' }, 'Nothing finished yet.'))]
  } },
  routines: { label: 'Routines', icon: '📋', async render(state) {
    const d = await api('/today')
    return [...d.routines.map((r) => sheet(r.name, h('p', {}, r.moves.join(', ')), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${r.name}?`)) { await api(`/routines/${r.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))), sheet('New routine', form([field('Name', input('name', { required: true })), field('Exercises, separated by commas', input('moves', { required: true }))], 'Save routine', async (v) => { await api('/routines', 'POST', { name: v.name, moves: v.moves.split(',').map((s) => s.trim()).filter(Boolean) }); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Liftlog', tabs }).show()
