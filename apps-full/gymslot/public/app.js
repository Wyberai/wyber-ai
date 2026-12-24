import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const bar = () => h('div', { class: 'lift' }, h('i'), h('b'), h('i'))
const time = (n) => `${String(n).padStart(2, '0')}:00`
const dates = (today, chosen, pick) => h('div', { class: 'days' }, Array.from({ length: 7 }, (_, i) => { const d = new Date(today + 'T12:00:00'); d.setDate(d.getDate() + i); const iso = d.toLocaleDateString('en-CA'); return h('button', { class: iso === chosen ? 'primary' : '', onclick: () => pick(iso) }, i ? d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }) : 'Today') }))
const grid = (stations, onTap) => stations.map((s) => sheet(s.name, s.closed ? h('p', { class: 'error' }, `Out of use: ${s.closed}`) : h('div', { class: 'hours' }, s.slots.map((x) => h('button', { class: `slot ${x.stage.replace(' ', '-')}${x.mine ? ' mine' : ''}`, disabled: x.past && x.stage === 'free', title: x.name ?? x.stage, 'aria-label': `${s.name} ${time(x.hour)} ${x.name ?? x.stage}`, onclick: () => onTap(s, x) }, time(x.hour), x.name && h('small', {}, x.name))))))

async function memberPage(token, date, given) {
  const d = given ?? await api(`/public/member/${token}${date ? `?date=${date}` : ''}`)
  const post = (body) => guard(async () => memberPage(token, d.date, await api('/public/member/' + token, 'POST', { date: d.date, ...body })))()
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.gym} · ${d.name}`)), h('main', { class: 'stack' }, bar(), ...d.mine.map((s) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${s.station_name} · ${time(s.hour)}`), badge(s.state === 'in' ? 'checked in' : 'held', s.state === 'in' ? 'good' : 'warn')), h('p', { class: 'muted' }, s.date), s.state === 'held' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => post({ what: 'in', slot: s.id }) }, 'I’m here'), h('button', { class: 'ghost', onclick: () => post({ what: 'cancel', slot: s.id }) }, 'Cancel')))), dates(d.today, d.date, (x) => guard(() => memberPage(token, x))()), ...grid(d.stations, (s, x) => { if (x.stage === 'free') post({ what: 'book', station: s.id, hour: x.hour }); else if (x.mine && x.stage === 'held' && confirm('Cancel this slot?')) post({ what: 'cancel', slot: x.id }) }), h('p', { class: 'muted' }, 'Check in from 10 minutes before until 15 after, or the slot goes back.'))))
}

function joinPage() {
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Gymslot')), h('main', { class: 'stack' }, bar(), sheet('Join', form([field('Your name', input('name', { required: true }))], 'Get my booking link', async (v) => { const r = await api('/public/join', 'POST', v); location.href = `/?m=${r.token}` }), h('p', { class: 'muted' }, 'Save the next page to your home screen. Its link is yours.')))))
}

const tabs = {
  floor: { label: 'Floor', icon: '🏋', async render(state) {
    const d = await api(`/floor${state.date ? `?date=${state.date}` : ''}`)
    return [bar(), dates(d.today, d.date, (x) => { state.date = x; state.show() }), ...grid(d.stations, guard(async (s, x) => { if (x.id && confirm(`Free ${x.name}’s slot at ${time(x.hour)}?`)) { await api(`/slots/${x.id}`, 'DELETE'); await state.show() } })), sheet('', h('a', { href: '/?join', target: '_blank' }, 'Member sign-up page'))]
  } },
  kit: { label: 'Kit', icon: '🛠', async render(state) {
    const d = await api('/floor')
    const close = (s) => guard(async () => { const why = s.closed ? '' : prompt(`Why is ${s.name} out of use?`); if (why === null) return; await api(`/stations/${s.id}/closed`, 'POST', { why }); await state.show() })
    return [...d.stations.map((s) => h('div', { class: 'card row between' }, h('span', {}, s.name, s.closed && h('small', { class: 'error' }, ` ${s.closed}`)), h('button', { onclick: close(s) }, s.closed ? 'Reopen' : 'Out of use'))), sheet('Add a station', form([field('Name', input('name', { required: true }))], 'Add', async (v) => { await api('/stations', 'POST', v); await state.show() })), sheet('Members', d.members.map((m) => h('p', {}, `${m.name}${m.missed ? ` · ${m.missed} no-shows` : ''}`)), !d.members.length && h('p', {}, 'No members yet.'))]
  } },
}

const q = new URLSearchParams(location.search)
if (q.has('m')) guard(() => memberPage(q.get('m')))()
else if (q.has('join')) joinPage()
else phone({ root, appName: 'Gymslot', tabs }).show()
