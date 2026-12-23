import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge, bars, stat, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const water = () => h('div', { class: 'pond' }, h('span', {}, '🐟'), h('i'), h('i'), h('i'))
const weight = (g) => (g ? `${(g / 1000).toFixed(2)} kg` : 'not weighed')
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

const tabs = {
  log: { label: 'Log', icon: '🎣', async render(state) {
    const d = await api('/log')
    const open = d.waters.filter((w) => !w.closed)
    const now = new Date().toTimeString().slice(0, 5)
    return [water(), !d.waters.length ? sheet('', h('p', {}, 'Add a water on the Waters tab.')) : !open.length ? sheet('', h('p', {}, 'Every water is in its close season.')) : sheet('Log a catch', form([field('Water', select('water', open.map((w) => [w.id, w.name]), state.water ?? open[0].id)), field('Species', input('species', { required: true })), h('div', { class: 'row' }, field('Weight, grams', input('grams', { type: 'number', min: 0 })), field('Time', input('time', { type: 'time', value: now }))), field('Bait or lure', input('bait', { value: state.bait ?? '' })), h('div', { class: 'row' }, field('Weather', input('weather', { placeholder: 'Overcast' })), field('Water °C', input('degrees', { type: 'number' }))), h('label', { class: 'row' }, input('released', { type: 'checkbox' }), 'Returned to the water')], 'Log it', async (v) => { state.water = v.water; state.bait = v.bait; await send('/catches', 'POST', { ...v, released: !!v.released }); await state.show() })), ...d.catches.slice(0, 15).map((c) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${cap(c.species)} · ${weight(c.grams)}`), badge(c.state, c.state === 'released' ? 'good' : '')), h('p', { class: 'muted' }, [c.date, c.time, c.water_name, c.bait, c.weather, c.degrees !== null && `${c.degrees}°C`, c.who].filter(Boolean).join(' · ')), (c.person === d.me || state.me.role === 'owner') && h('div', { class: 'row' }, c.state !== 'released' && h('button', { onclick: guard(async () => { await send(`/catches/${c.id}/release`, 'POST', {}); await state.show() }) }, 'Returned'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this catch?')) { await api(`/catches/${c.id}`, 'DELETE'); await state.show() } }) }, 'Delete'))))]
  } },
  works: { label: 'What works', icon: '🪱', async render() {
    const d = await api('/log'), w = d.what
    return w.total ? [h('div', { class: 'stats' }, stat('Catches', w.total), stat('Returned', w.returned)), bars('Baits', w.baits), bars('Time of day', w.times), sheet('Biggest of each', w.best.map((b) => h('p', {}, `${cap(b.species)} ${weight(b.grams)} · ${b.who}, ${b.date}`))), h('button', { onclick: guard(async () => downloadCsv('catches.csv', (await api('/export')).rows)) }, 'Download the log')] : sheet('', h('p', {}, 'Log a few catches first.'))
  } },
  waters: { label: 'Waters', icon: '🌊', async render(state) {
    const d = await api('/log')
    return [...d.waters.map((w) => sheet('', h('div', { class: 'row between' }, h('strong', {}, w.name), badge(w.closed ? 'closed' : 'open', w.closed ? 'bad' : 'good')), w.closed_from && h('p', { class: 'muted' }, `Close season ${w.closed_from} to ${w.closed_to}`), w.rules && h('p', {}, w.rules))), sheet('Add or change a water', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Closed from (MM-DD)', input('closed_from', { placeholder: '03-15' })), field('To', input('closed_to', { placeholder: '06-15' }))), field('Rules', input('rules', { placeholder: 'Barbless hooks only' }))], 'Save', async (v) => { await api('/waters', 'POST', v); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Catchlog', tabs }).show()
