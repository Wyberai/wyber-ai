import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const drum = () => h('div', { class: 'washer' }, h('div', {}, h('i'), h('i'), h('i')))
const days = (today, date, go) => h('div', { class: 'days' }, Array.from({ length: 7 }, (_, i) => { const d = new Date(today + 'T12:00:00'); d.setDate(d.getDate() + i); const key = d.toISOString().slice(0, 10); return h('button', { class: key === date ? 'primary' : '', onclick: () => go(key) }, d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })) }))
const cell = (s, label, onclick) => h('button', { class: `slot ${s.state}`, disabled: !onclick, onclick }, `${String(s.start).padStart(2, '0')}:00`, h('small', {}, label))

async function flatPage(token, date, given) {
  const d = given ?? await api(`/public/flat/${token}${date ? '?date=' + date : ''}`)
  const post = (body) => guard(async () => flatPage(token, d.date, await api('/public/flat/' + token, 'POST', { date: d.date, ...body })))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.building} · flat ${d.flat}`)), h('main', { class: 'stack' }, drum(), days(d.today, d.date, (k) => guard(() => flatPage(token, k))()), d.grid.map((m) => sheet(m.name, m.fault ? h('p', { class: 'error' }, `Out of order: ${m.fault}`) : h('div', { class: 'slots' }, m.slots.map((s) => s.mine ? cell(s, s.state === 'used' ? 'used' : 'yours', s.state === 'booked' ? () => { const start = confirm('Start your wash now? Cancel to give up the slot instead.'); if (start) post({ what: 'start', slot: s.id })(); else if (confirm('Give up this slot?')) post({ what: 'cancel', slot: s.id })() } : null) : cell(s, s.state === 'free' ? (s.past ? 'gone' : 'free') : 'taken', s.state === 'free' && !s.past ? post({ what: 'book', machine: m.id, start: s.start }) : null))), h('button', { class: 'ghost', onclick: () => { const fault = prompt(`What is wrong with ${m.name}?`); if (fault) post({ what: 'fault', machine: m.id, fault })() } }, 'Report a fault'))), h('p', { class: 'muted' }, `${d.limit} slots a week per flat. Tap a free slot to book it.`))))
}

const tabs = {
  slots: { label: 'Slots', icon: '🧺', async render(state) {
    const today = new Date().toLocaleDateString('en-CA')
    const d = await api('/days/' + (state.date ?? today))
    const who = state.flat ?? d.flats[0]?.id
    const book = (m, s) => guard(async () => { await api('/slots', 'POST', { flat: who, machine: m.id, date: d.date, start: s.start }); await state.show() })
    const drop = (s) => guard(async () => { if (confirm(`Cancel the slot for flat ${s.flat_name}?`)) { await api(`/slots/${s.id}`, 'DELETE'); await state.show() } })
    const pick = d.flats.length > 0 && select('flat', d.flats.map((f) => [f.id, `Flat ${f.name}`]), who)
    pick?.addEventListener?.('change', () => { state.flat = pick.value; state.show() })
    return [drum(), days(d.today, d.date, (k) => { state.date = k; state.show() }), pick && h('label', {}, 'Booking for', pick), ...d.grid.map((m) => sheet(m.name, m.fault ? h('div', {}, h('p', { class: 'error' }, `Out of order: ${m.fault}`), state.me.role === 'owner' && h('button', { onclick: guard(async () => { await api(`/machines/${m.id}/fixed`, 'POST', {}); await state.show() }) }, 'Fixed')) : h('div', { class: 'slots' }, m.slots.map((s) => cell(s, s.state === 'free' ? (s.past ? 'gone' : 'free') : `${s.flat_name} ${s.state === 'booked' ? '' : s.state}`, s.state === 'free' && !s.past && who ? book(m, s) : s.state === 'booked' ? drop(s) : null))))), (!d.grid.length || !d.flats.length) && sheet('', h('p', {}, 'Add machines and flats on the Block tab.'))]
  } },
  block: { label: 'Block', icon: '🏢', async render(state) {
    const today = new Date().toLocaleDateString('en-CA')
    const d = await api('/days/' + today)
    if (state.me.role !== 'owner') return [sheet('', h('p', {}, 'The manager adds machines and flats.'))]
    return [sheet('Machines', d.grid.map((m) => h('div', { class: 'row between' }, h('span', {}, m.name), m.fault ? badge('out of order', 'bad') : h('button', { class: 'ghost', onclick: guard(async () => { const fault = prompt(`What is wrong with ${m.name}?`); if (fault) { await api(`/machines/${m.id}/fault`, 'POST', { fault }); await state.show() } }) }, 'Fault'))), form([field('Machine name', input('name', { required: true }))], 'Add machine', async (v) => { await api('/machines', 'POST', v); await state.show() })), sheet('Flats', h('p', {}, d.flats.map((f) => h('a', { class: 'link', href: `/?flat=${f.token}`, target: '_blank' }, `Flat ${f.name}`))), form([field('Flat', input('name', { required: true })), field('Email', input('email', { type: 'email' }))], 'Add flat', async (v) => { await api('/flats', 'POST', v); await state.show() }))]
  } },
}

const token = new URLSearchParams(location.search).get('flat')
if (token) guard(() => flatPage(token))()
else phone({ root, appName: 'Laundry Turn', tabs }).show()
