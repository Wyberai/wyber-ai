import { $, h, api, field, input, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const road = () => h('div', { class: 'road' }, h('span', {}, '🚌'))
const soon = (j) => (j.inMinutes === null ? `Next on ${j.next}` : j.inMinutes < 0 ? `Leave now, ${-j.inMinutes} min past` : j.inMinutes > 90 ? `Today, leave at ${j.leaveAt}` : `Leave in ${j.inMinutes} min`)
let tick

const tabs = {
  next: { label: 'Next', icon: '⏱', async render(state) {
    const d = await api('/journeys')
    clearInterval(tick)
    tick = setInterval(() => { if (state.view === 'next' && document.visibilityState === 'visible') state.show() }, 60000)
    const post = (j, a) => guard(async () => { await send(`/routes_/${j.id}/${a}`, 'POST', {}); await state.show() })
    return [road(), ...d.journeys.map((j) => sheet('', h('div', { class: 'row between' }, h('h2', {}, j.name), badge(j.stage, j.stage === 'arrived' ? 'good' : j.stage === 'en route' ? 'warn' : '')), h('p', { class: 'board' }, j.leaveAt), h('p', { class: j.inMinutes !== null && j.inMinutes < 5 && j.stage === 'planned' ? 'error' : '' }, j.stage === 'planned' ? soon(j) : `Arrive by ${j.by}`), h('p', { class: 'muted' }, `Get ready ${j.readyAt} · ${j.travel} min journey${j.learned ? ' from your own times' : ' (your guess)'} · ${j.buffer} spare${j.note ? ' · ' + j.note : ''}`), h('div', { class: 'row' }, j.stage === 'en route' ? [h('button', { class: 'primary', onclick: post(j, 'arrive') }, 'I have arrived'), h('button', { class: 'ghost', onclick: post(j, 'cancel') }, 'Cancel')] : h('button', { class: 'primary', onclick: post(j, 'leave') }, 'Leaving now')))), !d.journeys.length && sheet('', h('p', {}, 'Add a journey on the Plan tab.'))]
  } },
  plan: { label: 'Plan', icon: '🗓', async render(state) {
    const d = await api('/journeys')
    return [sheet('Add a journey', form([field('Name', input('name', { required: true, placeholder: 'To work' })), field('Arrive by', input('by', { type: 'time', value: '09:00', required: true })), h('div', { class: 'row' }, DAYS.map((n, i) => h('label', {}, input('d' + i, { type: 'checkbox', checked: i > 0 && i < 6 }), n))), field('Usual journey, minutes', input('guess', { type: 'number', value: 30, min: 1 })), h('div', { class: 'row' }, field('Get ready', input('ready', { type: 'number', value: 20, min: 0 })), field('Spare', input('buffer', { type: 'number', value: 5, min: 0 }))), field('Note', input('note', { placeholder: 'The 42 from the corner' }))], 'Add', async (v) => { await api('/routes_', 'POST', { name: v.name, by: v.by, days: DAYS.map((_, i) => (v['d' + i] ? i : null)).filter((x) => x !== null), guess: Number(v.guess), ready: Number(v.ready), buffer: Number(v.buffer), note: v.note }); state.view = 'next'; await state.show() })), ...d.journeys.map((j) => sheet('', h('div', { class: 'row between' }, h('span', {}, `${j.name}: ${j.days.map((x) => DAYS[x]).join(' ')} by ${j.by}`), h('button', { class: 'ghost', 'aria-label': `Delete ${j.name}`, onclick: guard(async () => { if (confirm(`Delete ${j.name}?`)) { await api(`/routes_/${j.id}`, 'DELETE'); await state.show() } }) }, '✕'))))]
  } },
  record: { label: 'Record', icon: '📈', async render() {
    const d = await api('/journeys')
    return [...d.journeys.map((j) => sheet(j.name, h('p', { class: 'board' }, j.onTime === null ? '–' : j.onTime + '%'), h('p', { class: 'muted' }, `on time over ${j.journeys} journeys`))), sheet('Recent', d.recent.map((t) => h('div', { class: 'row between' }, h('span', {}, `${t.date} ${t.name}`), h('span', { class: t.late ? 'error' : 'muted' }, `${t.minutes} min${t.late ? `, ${t.late} late` : ''}`))), !d.recent.length && h('p', { class: 'muted' }, 'Your journeys show here.'))]
  } },
}

phone({ root: $('#root'), appName: 'Commutly', tabs }).show()
