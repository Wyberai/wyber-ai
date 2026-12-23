import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { planned: '', due: 'warn', sown: 'good' }
const bed = () => h('div', { class: 'bed' }, Array.from({ length: 7 }, (_, i) => h('span', { style: `--i:${i}` }, h('b', {}, '🌱'))))
const week = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

function card(s, state) {
  const post = (path, body) => guard(async () => { await send(`/sowings/${s.id}/${path}`, 'POST', body); await state.show() })
  return sheet('', h('div', { class: 'row between' }, h('strong', {}, s.name), badge(s.late ? 'late' : s.stage, s.late ? 'bad' : tone[s.stage])), h('p', { class: 'muted' }, s.sown ? `Sown ${week(s.sown)}${s.seeds ? `, ${s.seeds} seeds` : ''} · harvest about ${week(s.harvest)}${s.rate !== null ? ` · ${s.rate}% up` : ''}` : `${s.place} · week of ${week(s.date)}`), s.note && h('p', {}, s.note), !s.sown ? h('button', { class: 'primary', onclick: () => { const seeds = prompt('How many seeds? (leave blank if not counting)', ''); if (seeds !== null) post('sown', { seeds })() } }, 'Sown') : s.seeds && s.up === null && h('button', { onclick: () => { const up = prompt(`How many of ${s.seeds} came up?`); if (up) post('up', { up })() } }, 'Count what came up'))
}

const tabs = {
  week: { label: 'This week', icon: '🌱', async render(state) {
    const d = await api('/year')
    const due = d.sowings.filter((s) => s.stage === 'due')
    const next = d.sowings.filter((s) => s.stage === 'planned').slice(0, 4)
    return [bed(), h('h2', {}, due.length ? `${due.length} to sow` : 'Nothing to sow this week'), ...due.map((s) => card(s, state)), next.length > 0 && h('h2', {}, 'Coming up'), ...next.map((s) => card(s, state)), !d.crops.length && sheet('', h('p', {}, 'Pick crops on the Crops tab and set your last frost.'))]
  } },
  year: { label: 'Sown', icon: '📅', async render(state) {
    const d = await api('/year')
    const done = d.sowings.filter((s) => s.stage === 'sown')
    const year = Number(d.today.slice(0, 4))
    return [...(done.length ? done.map((s) => card(s, state)) : [sheet('', h('p', {}, 'Nothing sown yet.'))]), h('button', { onclick: guard(async () => { await api('/years', 'POST', { year: year + 1 }); await state.show() }) }, `Plan ${year + 1}`)]
  } },
  crops: { label: 'Crops', icon: '🥕', async render(state) {
    const d = await api('/year')
    const spare = d.library.filter((n) => !d.crops.some((c) => c.name === n))
    return [sheet('Last spring frost where you are', form([field('Date', input('date', { type: 'date', value: `${d.today.slice(0, 4)}-${d.frost}`, required: true }))], 'Set frost date', async (v) => { await api('/frost', 'POST', v); await state.show() })), spare.length > 0 && sheet('Add a common crop', h('div', { class: 'row' }, spare.map((n) => h('button', { onclick: guard(async () => { await api('/crops', 'POST', { library: n }); await state.show() }) }, `+ ${n}`)))), sheet('Your own crop', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Weeks from frost (minus is before)', input('weeks', { type: 'number', value: 0 })), field('Sow', select('place', [['outdoors', 'outdoors'], ['indoors', 'indoors']], 'outdoors'))), h('div', { class: 'row' }, field('Days to harvest', input('days', { type: 'number', value: 90 })), field('Again every (weeks)', input('every', { type: 'number', min: 1 })))], 'Add crop', async (v) => { await api('/crops', 'POST', v); await state.show() })), ...d.crops.map((c) => h('div', { class: 'card row between' }, h('span', {}, `${c.name} · ${c.weeks < 0 ? `${-c.weeks} weeks before` : `${c.weeks} weeks after`} · ${c.place}`), h('button', { class: 'ghost', 'aria-label': `Remove ${c.name}`, onclick: guard(async () => { if (confirm(`Remove ${c.name} and its sowings?`)) { await api(`/crops/${c.id}`, 'DELETE'); await state.show() } }) }, '✕')))]
  } },
}

phone({ root: $('#root'), appName: 'Seedcalendar', tabs }).show()
