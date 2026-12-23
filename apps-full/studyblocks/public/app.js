import { $, h, api, field, input, form } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { 'not started': 'bad', revising: 'warn', mastered: 'good' }
const stack = () => h('div', { class: 'blocks' }, Array.from({ length: 9 }, (_, i) => h('i', { style: `--i:${i}` })))

// One timer for the block being worked on; it survives switching tabs.
let timer = null
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
function timerCard(state, d) {
  const t = d.plan.find((x) => x.id === timer.topic)
  if (!t) { timer = null; return false }
  const face = h('p', { class: 'timer' })
  const tick = () => { if (!face.isConnected && face.textContent) return clearInterval(run); const left = Math.max(0, Math.round((timer.end - Date.now()) / 1000)); face.textContent = left ? clock(left) : 'Time' }
  const run = setInterval(tick, 500)
  tick()
  return sheet(`${t.subject_name}: ${t.name}`, face, h('p', { class: 'muted' }, 'How well do you know it now?'), h('div', { class: 'row' }, [1, 2, 3, 4, 5].map((c) => h('button', { onclick: guard(async () => { const minutes = Math.max(1, Math.round((Date.now() - timer.start) / 60000)); timer = null; clearInterval(run); await send(`/topics/${t.id}/review`, 'POST', { confidence: c, minutes: Math.min(minutes, 600) }); await state.show() }) }, String(c)))))
}

const tabs = {
  today: { label: 'Today', icon: '⏱', async render(state) {
    const d = await api('/study')
    const begin = (t) => guard(async () => { timer = { topic: t.id, start: Date.now(), end: Date.now() + d.blockMinutes * 60000 }; await state.show() })
    return [stack(), ...d.risk.map((r) => sheet('', h('p', { class: 'error' }, `${r.name} is in ${r.days} days. Still weak: ${r.topics.join(', ')}`))), timer && timerCard(state, d), ...d.plan.filter((t) => t.id !== timer?.topic).map((t) => sheet('', h('div', { class: 'row between' }, h('strong', {}, t.name), badge(t.why, t.why === 'new' ? '' : 'warn')), h('div', { class: 'row between' }, h('span', { class: 'muted' }, t.subject_name), h('button', { class: 'primary', onclick: begin(t) }, `Start ${d.blockMinutes} min`)))), !d.plan.length && sheet('', h('p', {}, d.subjects.length ? 'Nothing due today.' : 'Add a subject on the Subjects tab.'))]
  } },
  subjects: { label: 'Subjects', icon: '📚', async render(state) {
    const d = await api('/study')
    return [...d.subjects.map((s) => h('div', { class: 'stack' }, h('h2', {}, s.name), h('p', { class: 'muted' }, s.days >= 0 ? `Exam in ${s.days} days (${s.exam})` : `Sat on ${s.exam}`), ring(s.topics.filter((t) => t.stage === 'mastered').length, s.topics.length, 'mastered'), ...s.topics.map((t) => h('div', { class: 'card row between' }, h('span', {}, t.name), badge(t.stage, tone[t.stage]))), sheet('', form([field('Topics, one a line', h('textarea', { name: 'names', rows: 3, required: true }))], 'Add topics', async (v) => { await api(`/subjects/${s.id}/topics`, 'POST', v); await state.show() }), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${s.name} and its topics?`)) { await api(`/subjects/${s.id}`, 'DELETE'); await state.show() } }) }, 'Remove subject')))), sheet('Add a subject', form([field('Subject', input('name', { required: true })), field('Exam date', input('exam', { type: 'date', required: true, min: d.today }))], 'Add subject', async (v) => { await api('/subjects', 'POST', v); await state.show() }))]
  } },
  week: { label: 'Week', icon: '📊', async render() {
    const d = await api('/study')
    return [bars('Minutes each day', d.week), ...d.subjects.map((s) => sheet('', h('div', { class: 'row between' }, h('strong', {}, s.name), h('span', {}, `${s.ready}% ready`))))]
  } },
}

phone({ root: $('#root'), appName: 'Studyblocks', tabs }).show()
