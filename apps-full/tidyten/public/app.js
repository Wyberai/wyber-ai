import { $, h, api, toast, field, input, form } from '/kit.js'
import { guard, badge, bars, stat } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { messy: 'bad', started: 'warn', cleared: 'good' }
let tick

const tabs = {
  go: { label: 'Go', icon: '✨', async render(state) {
    const d = await api('/home')
    clearInterval(tick)
    const s = d.next
    if (!s) return [h('div', { class: 'sparkle' }, '✨'), sheet('', h('h2', {}, 'Nothing needs you'), h('p', { class: 'muted' }, 'Every corner is fine for now.'))]
    const act = (a, body = {}) => guard(async () => { const r = await send(`/spots/${s.id}/${a}`, 'POST', body); if (a === 'stop' && r.minutes) toast(`${r.minutes} minutes. Nice.`); await state.show() })
    const clock = h('strong', { class: 'clock' }, '10:00'), offset = d.now - Date.now()
    const draw = () => { const left = Math.max(0, 600 - Math.floor((Date.now() + offset - s.started) / 1000)); clock.textContent = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Time!'; clock.style.setProperty('--p', 100 - left / 6) }
    if (s.started) { draw(); tick = setInterval(() => clock.isConnected && draw(), 500) }
    return [h('div', { class: 'sparkle' }, '✨'), sheet('', h('p', { class: 'muted' }, s.room), h('h1', {}, s.name), clock, s.started ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: act('stop', { finished: true }) }, 'All clear'), h('button', { onclick: act('stop', { finished: false }) }, 'Stop, not finished')) : h('div', { class: 'row' }, h('button', { class: 'primary', onclick: act('start') }, 'Start ten minutes'), h('button', { onclick: act('skip') }, 'Not this one')))]
  } },
  spots: { label: 'Spots', icon: '🗄', async render(state) {
    const d = await api('/home')
    return [...d.spots.map((s) => sheet('', h('div', { class: 'row between' }, h('strong', {}, s.name), badge(s.stage, tone[s.stage])), h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${s.room} · every ${s.every} days · ${s.cleared ? 'cleared ' + s.cleared : 'never yet'}`), h('button', { class: 'ghost', 'aria-label': `Remove ${s.name}`, onclick: guard(async () => { if (confirm(`Remove ${s.name}?`)) { await api(`/spots/${s.id}`, 'DELETE'); await state.show() } }) }, '✕')))), sheet('Add a spot', form([field('Spot', input('name', { required: true })), field('Room', input('room', { required: true })), field('Gets messy every how many days', input('every', { type: 'number', value: 7, min: 1 }))], 'Add', async (v) => { await api('/spots', 'POST', { ...v, every: Number(v.every) }); await state.show() }))]
  } },
  week: { label: 'Week', icon: '📊', async render() {
    const d = await api('/home')
    return [h('div', { class: 'stats' }, stat('Minutes', d.stats.weekMinutes), stat('Cleared', d.stats.cleared), stat('Days in a row', d.stats.streak)), bars('Minutes a day', d.stats.week.map((w) => ({ name: w.date.slice(5), value: w.minutes }))), bars('Who did it', d.stats.who)]
  } },
}

phone({ root: $('#root'), appName: 'Tidyten', tabs }).show()
