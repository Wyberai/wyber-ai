import { $, h, api, toast, field, input, select, form, swap } from '/kit.js'
import { guard, badge, money, toCents, stat, bars } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const tone = { parked: 'good', expiring: 'bad', collected: '' }
const pin = () => h('div', { class: 'lot' }, h('span', {}, '📍'), h('i'))
const timeLeft = (m) => (m === null ? 'No time limit' : m < 0 ? `Expired ${-m} min ago` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`)
const where = (s) => [h('p', { class: 'place' }, s.place, s.level && h('b', {}, s.level)), s.note && h('p', {}, s.note), h('p', { class: s.stage === 'expiring' ? 'error' : 'muted' }, timeLeft(s.left)), h('a', { class: 'primary button', href: s.map, target: '_blank', rel: 'noopener' }, 'Open the map')]

async function shared(token) {
  const s = await api('/public/spot/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${s.vehicle_name} is here`)), h('main', { class: 'stack' }, pin(), sheet('', ...where(s)))))
}

const tabs = {
  find: { label: 'Find', icon: '📍', async render(state) {
    const d = await api('/garage')
    return [pin(), ...d.parked.map((s) => sheet('', h('div', { class: 'row between' }, h('h2', {}, s.vehicle_name), badge(s.stage, tone[s.stage])), ...where(s), h('div', { class: 'row' }, h('button', { onclick: guard(async () => { await send(`/spots/${s.id}/extend`, 'POST', { minutes: 60 }); await state.show() }) }, '+1 hour'), h('button', { onclick: guard(async () => { await send(`/spots/${s.id}/collect`, 'POST', {}); await state.show() }) }, 'Collected')), h('input', { value: `${location.origin}/?spot=${s.token}`, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Share link' }))), !d.parked.length && sheet('', h('p', {}, 'Nothing is parked. Pin it on the Park tab.'))]
  } },
  park: { label: 'Park', icon: '🅿', async render(state) {
    const d = await api('/garage')
    let pos = {}
    const here = h('button', { type: 'button', onclick: () => navigator.geolocation?.getCurrentPosition((p) => { pos = { lat: p.coords.latitude, lng: p.coords.longitude }; here.textContent = 'Position saved ✓' }, () => toast('Position not available')) }, 'Use my position')
    return [sheet('Pin it', here, form([field('Vehicle', select('vehicle', d.vehicles.map((v) => [v.id, v.name + (v.plate ? ' · ' + v.plate : '')]), d.vehicles[0].id)), field('Where', input('place', { required: true, placeholder: 'Station car park' })), field('Level or bay', input('level')), field('Note', input('note', { placeholder: 'By the lift' })), h('div', { class: 'row' }, field('Ticket minutes', input('minutes', { type: 'number', min: 1 })), field('Paid', input('cost', { type: 'number', step: '0.01', value: 0 })))], 'Pin it', async (v) => { await send('/spots', 'POST', { ...v, ...pos, minutes: v.minutes ? Number(v.minutes) : null, cost: toCents(v.cost) }); state.view = 'find'; await state.show() })), sheet('Another vehicle', form([field('Name', input('name', { required: true })), field('Plate', input('plate'))], 'Add', async (v) => { await api('/vehicles', 'POST', v); await state.show() }))]
  } },
  history: { label: 'History', icon: '🧾', async render(state) {
    const d = await api('/garage')
    return [h('div', { class: 'stats' }, stat('This month', money(d.month.spent, d.currency)), stat('Times', d.month.times)), bars('Where you park most', d.month.favourites), ...d.past.map((s) => sheet('', h('div', { class: 'row between' }, h('strong', {}, s.place), h('span', { class: 'muted' }, money(s.cost, d.currency))), h('p', { class: 'muted' }, `${new Date(s.at).toLocaleDateString()} · ${s.vehicle_name} · ${s.who}`))), state.me.role === 'owner' && sheet('Settings', form([field('Warn this many minutes before', input('warnMinutes', { type: 'number', value: d.warnMinutes })), field('Currency code', input('currency', { value: d.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }))]
  } },
}

const token = new URLSearchParams(location.search).get('spot')
if (token) guard(() => shared(token))()
else phone({ root, appName: 'Parkpin', tabs }).show()
