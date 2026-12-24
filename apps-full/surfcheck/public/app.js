import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const sea = () => h('div', { class: 'sea' }, h('i'), h('i'), h('i'), h('span', {}, '🏄'))
const stars = (n) => h('span', { class: 'stars', 'aria-label': `${n} of 5` }, '★'.repeat(n) + '☆'.repeat(5 - n))
const options = (list) => list.map((x) => [x, x])

function reading(s, d, state) {
  const c = s.check
  return h('details', {}, h('summary', {}, c ? 'Update the reading' : 'Add a reading'), form([h('div', { class: 'row' }, field('Swell, cm', input('cm', { type: 'number', required: true, value: c?.cm ?? '' })), field('Period, s', input('period', { type: 'number', required: true, value: c?.period ?? '' }))), h('div', { class: 'row' }, field('Wind from', select('wind', options(d.winds), c?.wind ?? s.offshore)), field('Knots', input('knots', { type: 'number', required: true, value: c?.knots ?? '' })), field('Tide', select('tide', options(d.tides), c?.tide ?? 'mid'))), field('Your call', input('call', { value: c?.call ?? '' }))], 'Save', async (v) => { await send(`/spots/${s.id}/check`, 'POST', { ...v, date: d.date }); await state.show() }))
}

const tabs = {
  call: { label: 'Call', icon: '🌊', async render(state) {
    const d = await api(`/surf${state.date ? `?date=${state.date}` : ''}`)
    const days = Array.from({ length: 4 }, (_, i) => { const x = new Date(d.today + 'T12:00:00'); x.setDate(x.getDate() + i); return [x.toLocaleDateString('en-CA'), i ? x.toLocaleDateString(undefined, { weekday: 'short' }) : 'Today'] })
    return [sea(), h('div', { class: 'row' }, days.map(([iso, label]) => h('button', { class: iso === d.date ? 'primary' : '', onclick: () => { state.date = iso; state.show() } }, label))), ...d.spots.map((s) => sheet('', h('div', { class: 'row between' }, h('strong', {}, s.name), s.check ? stars(s.check.stars) : badge('no reading', '')), s.check && h('p', {}, `${s.check.cm} cm @ ${s.check.period}s · ${s.check.wind} ${s.check.knots} kn · ${s.check.tide} tide`), s.check?.why.length > 0 && h('p', { class: 'muted' }, `Against it: ${s.check.why.join(', ')}`), s.check?.call && h('p', { class: 'say' }, `${s.check.call} (${s.check.who})`), s.hazards && h('p', { class: 'error' }, s.hazards), h('div', { class: 'row' }, h('button', { class: s.mine ? 'primary' : '', 'aria-pressed': String(s.mine), onclick: guard(async () => { await send(`/spots/${s.id}/going`, 'POST', { date: d.date }); await state.show() }) }, s.mine ? 'I’m going ✓' : 'I’m going'), s.crew.length > 0 && h('small', {}, s.crew.join(', '))), reading(s, d, state))), !d.spots.length && sheet('', h('p', {}, 'Add your spots on the Spots tab.'))]
  } },
  log: { label: 'Log', icon: '📒', async render(state) {
    const d = await api('/surf')
    return [d.spots.length > 0 && sheet('Log a session', form([field('Spot', select('spot', d.spots.map((s) => [s.id, s.name]), d.spots[0].id)), h('div', { class: 'row' }, field('Minutes', input('minutes', { type: 'number', required: true, value: 60 })), field('Stars', input('stars', { type: 'number', min: 1, max: 5, value: 3 }))), field('Note', input('note'))], 'Save', async (v) => { await send(`/spots/${v.spot}/surfed`, 'POST', v); await state.show() })), ...d.sessions.map((s) => sheet('', h('div', { class: 'row between' }, h('strong', {}, s.spot_name), stars(s.stars)), h('p', { class: 'muted' }, `${s.date} · ${s.minutes} min`), s.note && h('p', {}, s.note)))]
  } },
  spots: { label: 'Spots', icon: '📍', async render(state) {
    const d = await api('/surf')
    return [sheet('Add a spot', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Works from, cm', input('min_cm', { type: 'number', value: 60 })), field('Up to, cm', input('max_cm', { type: 'number', value: 250 }))), h('div', { class: 'row' }, field('Shortest period, s', input('min_period', { type: 'number', value: 9 })), field('Offshore wind', select('offshore', options(d.winds), 'E')), field('Tide', select('tide', options(['any', ...d.tides]), 'any'))), field('Hazards', input('hazards', { placeholder: 'Rip by the groyne' }))], 'Add spot', async (v) => { await api('/spots', 'POST', v); await state.show() })), ...d.spots.map((s) => h('div', { class: 'card row between' }, h('span', {}, `${s.name} · ${s.min_cm}–${s.max_cm} cm · ${s.offshore} offshore`), state.me.role === 'owner' && h('button', { class: 'ghost', 'aria-label': `Remove ${s.name}`, onclick: guard(async () => { if (confirm(`Remove ${s.name} and its history?`)) { await api(`/spots/${s.id}`, 'DELETE'); await state.show() } }) }, '✕'))), sheet('', h('p', { class: 'muted' }, 'Ratings come from what your crew types in. Check the official forecast and the water before paddling out.'))]
  } },
}

phone({ root: $('#root'), appName: 'Surfcheck', tabs }).show()
