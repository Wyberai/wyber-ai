import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { settling: 'warn', asleep: 'good', awake: '' }
const span = (m) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} m`
const clock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
const sky = (asleep) => h('div', { class: 'sky' + (asleep ? ' night' : '') }, h('span', {}, asleep ? '🌙' : '☀️'), asleep && [1, 2, 3].map(() => h('i', {}, 'z')))

const tabs = {
  now: { label: 'Now', icon: '🌙', async render(state) {
    const d = await api('/nest')
    const mark = (b, s) => guard(async () => { await send(`/babies/${b.id}/${s}`, 'POST', {}); await state.show() })
    const earlier = (b) => () => { const x = dialog('Add an earlier sleep', form([field('Fell asleep', input('asleep', { type: 'datetime-local', required: true })), field('Woke', input('awake', { type: 'datetime-local', required: true }))], 'Add', async (v) => { await api(`/babies/${b.id}/past`, 'POST', v); x.close(); await state.show() })) }
    if (!d.babies.length) return sheet('', h('p', {}, state.me.role === 'owner' ? 'Add your baby on the Family tab.' : 'Waiting for the first baby to be added.'))
    return d.babies.map((b) => h('div', { class: 'stack' }, sky(b.stage === 'asleep'), sheet('', h('div', { class: 'row between' }, h('h2', {}, b.name), badge(b.stage, tone[b.stage])), b.since && h('p', {}, `${b.stage === 'awake' ? 'Awake' : b.stage === 'asleep' ? 'Asleep' : 'Settling'} since ${clock(b.since)}, ${span(Math.round((d.now - b.since) / 60000))}`), b.usualAwake && b.stage === 'awake' && h('p', { class: 'muted' }, `Usually sleeps again after about ${span(b.usualAwake)} awake`), h('div', { class: 'row big' }, b.stage === 'awake' && h('button', { onclick: mark(b, 'settling') }, 'Settling'), b.stage !== 'asleep' && h('button', { class: 'primary', onclick: mark(b, 'asleep') }, 'Asleep'), b.stage !== 'awake' && h('button', { class: 'primary', onclick: mark(b, 'awake') }, 'Awake'))), sheet('Today', h('p', {}, `${span(b.today)} asleep · ${b.wakes} night wake${b.wakes === 1 ? '' : 's'}`), b.sleeps.map((s) => h('div', { class: 'row between' }, h('span', { class: 'muted' }, s.asleep ? `${clock(s.asleep)}${s.awake ? ' – ' + clock(s.awake) : ''} · ${span(s.minutes)} · ${s.by_}` : `Settling · ${s.by_}`), h('button', { class: 'ghost', 'aria-label': 'Delete', onclick: guard(async () => { if (confirm('Delete this sleep?')) { await api(`/sleeps/${s.id}`, 'DELETE'); await state.show() } }) }, '✕'))), h('button', { onclick: earlier(b) }, 'Add an earlier one'))))
  } },
  week: { label: 'Week', icon: '📊', async render() {
    const d = await api('/nest')
    return d.babies.map((b) => bars(`${b.name}, hours asleep`, b.week.map((w) => ({ name: w.date.slice(5), value: w.minutes })), span))
  } },
  family: { label: 'Family', icon: '🍼', async render(state) {
    const d = await api('/nest')
    if (state.me.role !== 'owner') return sheet('', h('p', {}, 'Only the account owner changes this.'))
    return [...d.babies.map((b) => sheet('', h('div', { class: 'row between' }, h('span', {}, `${b.name}, born ${b.born}`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${b.name}?`)) { await api(`/babies/${b.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))), sheet('Add a baby', form([field('Name', input('name', { required: true })), field('Born', input('born', { type: 'date', required: true }))], 'Add', async (v) => { await api('/babies', 'POST', v); state.view = 'now'; await state.show() })), h('p', { class: 'muted' }, 'Add the other people who look after them under Me, so everyone sees the same thing.')]
  } },
}

const app = phone({ root: $('#root'), appName: 'Napnest', tabs })
app.show()
// The other carer may have changed something while this screen was open.
setInterval(() => { if (!document.hidden && app.state.view === 'now' && !document.querySelector('dialog[open]')) app.show().catch(() => {}) }, 30000)
