import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, bars } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const glass = (drunk, goal) => h('div', { class: 'glass', role: 'img', 'aria-label': `${drunk} of ${goal} millilitres` }, h('div', { class: 'water', style: `--level:${Math.min(100, (drunk / goal) * 100)}%` }), h('div', { class: 'reading' }, h('strong', {}, `${drunk}`), h('span', {}, `of ${goal} ml`)))

const tabs = {
  today: { label: 'Today', icon: '💧', async render(state) {
    const d = await api('/today')
    const post = (path, body) => guard(async () => { await send(path, 'POST', body); await state.show() })
    const later = () => { const x = dialog('Plan a drink', form([field('Which', select('cup', d.cups.map((c) => [c.id, c.name]), d.cups[0]?.id)), field('When', input('at', { type: 'time', required: true }))], 'Plan it', async (v) => { await api('/drinks', 'POST', v); x.close(); await state.show() })) }
    return [glass(d.drunk, d.goal), h('p', { class: 'muted mid' }, d.drunk >= d.goal ? 'Goal reached. Nicely done.' : d.behind > 200 ? `About ${d.behind} ml behind your usual pace.` : 'Right on pace.'), h('div', { class: 'cups' }, d.cups.map((c) => h('button', { class: 'primary', onclick: post('/drinks', { cup: c.id }) }, h('b', {}, c.name), h('small', {}, `${c.ml} ml`)))), h('button', { onclick: later }, 'Plan one for later'), sheet('Today', d.drinks.map((x) => h('div', { class: 'row between' }, h('span', {}, `${x.time} ${x.name}, ${x.ml} ml`), x.state === 'planned' ? h('span', { class: 'row' }, h('button', { class: 'primary', onclick: post(`/drinks/${x.id}/logged`, {}) }, 'Had it'), h('button', { class: 'ghost', onclick: post(`/drinks/${x.id}/skipped`, {}) }, 'Skip')) : h('button', { class: 'ghost', 'aria-label': 'Remove', onclick: post(`/drinks/${x.id}/remove`, {}) }, '✕'))), !d.drinks.length && h('p', { class: 'muted' }, 'Nothing yet today.'))]
  } },
  week: { label: 'Week', icon: '📊', async render() {
    const d = await api('/today')
    return [sheet('', h('h2', {}, `${d.streak} day${d.streak === 1 ? '' : 's'} on goal`)), bars('Last seven days', d.week.map((w) => ({ name: w.date.slice(5), value: w.ml })), (v) => `${v} ml`)]
  } },
  cups: { label: 'Cups', icon: '🥛', async render(state) {
    const d = await api('/today')
    return [sheet('Your day', form([field('Daily amount, ml', input('goal', { type: 'number', value: d.goal, step: 50 })), field('Wake', input('wake', { type: 'time', value: d.wake })), field('Bed', input('sleep', { type: 'time', value: d.sleep }))], 'Save', async (v) => { await api('/plan', 'POST', { ...v, goal: Number(v.goal) }); await state.show() })), sheet('Cups', d.cups.map((c) => h('div', { class: 'row between' }, h('span', {}, `${c.name} · ${c.ml} ml · counts ${c.counts}%`), h('button', { class: 'ghost', 'aria-label': `Remove ${c.name}`, onclick: guard(async () => { await api(`/cups/${c.id}`, 'DELETE'); await state.show() }) }, '✕'))), form([field('Name', input('name', { required: true })), field('Size, ml', input('ml', { type: 'number', value: 300 })), field('Counts as %', input('counts', { type: 'number', value: 100 }))], 'Add cup', async (v) => { await api('/cups', 'POST', { name: v.name, ml: Number(v.ml), counts: Number(v.counts) }); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Sipwise', tabs }).show()
