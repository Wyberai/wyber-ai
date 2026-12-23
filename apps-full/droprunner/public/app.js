import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const root = $('#root')
const tone = { loaded: '', 'en route': 'warn', delivered: 'good', failed: 'bad' }
const lorry = () => h('div', { class: 'lane' }, h('span', {}, '🚚'))

async function trackPage(token) {
  const d = await api('/public/track/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.firm)), h('main', { class: 'stack' }, lorry(), sheet(d.ref, badge(d.state, tone[d.state]), h('p', {}, `${d.parcels} parcel${d.parcels > 1 ? 's' : ''}, due ${d.date}`), (d.state === 'loaded' || d.state === 'en route') && h('p', {}, d.stopsBefore ? `${d.stopsBefore} stops before yours` : 'You are next'), d.received_by && h('p', {}, `Taken in by ${d.received_by}`), d.reason && h('p', {}, `Missed: ${d.reason}`)))))
}

const tabs = {
  round: { label: 'Round', icon: '🚚', async render(state) {
    const d = await api('/round')
    const owner = state.me.role === 'owner'
    const act = (s, name, body) => guard(async () => { await send(`/stops/${s.id}/${name}`, 'POST', body); await state.show() })
    const deliver = (s) => () => { const x = dialog(`Delivered to ${s.name}`, form([field('Who took it in', input('received_by', { required: true }))], 'Delivered', async (v) => { x.close(); await act(s, 'delivered', v)() })) }
    const miss = (s) => () => { const x = dialog('Could not deliver', form([field('Why', select('reason', d.reasons.map((r) => [r, r]), d.reasons[0]))], 'Record', async (v) => { x.close(); await act(s, 'failed', v)() })) }
    const who = (s) => { const el = select('driver', [['', 'No driver yet'], ...d.drivers.map((p) => [p.id, p.name])], s.driver ?? ''); el.addEventListener('change', guard(async () => { await api(`/stops/${s.id}/assign`, 'POST', { driver: el.value }); await state.show() })); return el }
    return [lorry(), ring(d.done, d.stops.length, 'delivered'), d.stops.map((s) => { const open = s.state === 'loaded' || s.state === 'en route'; return sheet('', h('div', { class: 'row between' }, h('h2', {}, `${s.name}`), badge(s.state, tone[s.state])), h('p', {}, s.address), h('p', { class: 'muted' }, `${s.ref} · ${s.parcels} parcel${s.parcels > 1 ? 's' : ''}${s.note ? ' · ' + s.note : ''}${s.received_by ? ' · taken by ' + s.received_by : ''}${s.reason ? ' · ' + s.reason : ''}`), open && h('div', { class: 'row' }, s.state === 'loaded' && h('button', { onclick: act(s, 'go', {}) }, 'Set off'), h('button', { class: 'primary', onclick: deliver(s) }, 'Delivered'), h('button', { onclick: miss(s) }, 'Missed'), h('button', { class: 'ghost', 'aria-label': 'Earlier', onclick: act(s, 'up', {}) }, '↑'), h('button', { class: 'ghost', 'aria-label': 'Later', onclick: act(s, 'down', {}) }, '↓')), owner && open && who(s), owner && h('a', { href: s.track, target: '_blank' }, 'Tracking link')) }), !d.stops.length && sheet('', h('p', {}, 'No stops on your round today.'))]
  } },
  missed: { label: 'Missed', icon: '↩', async render(state) {
    const d = await api('/round')
    return d.missed.length ? d.missed.map((s) => sheet(`${s.ref} ${s.name}`, h('p', {}, `${s.reason} on ${s.date}`), h('p', { class: 'muted' }, s.address), state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/stops/${s.id}/retry`, 'POST', {}); await state.show() }) }, 'Try again tomorrow'))) : sheet('', h('p', {}, 'Nothing missed. Good going.'))
  } },
  add: { label: 'Add', icon: '＋', async render(state) {
    if (state.me.role !== 'owner') return sheet('', h('p', {}, 'The office adds stops.'))
    const d = await api('/round')
    return sheet('New stop', form([field('Name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Parcels', input('parcels', { type: 'number', value: 1, min: 1 })), field('Day', input('date', { type: 'date', value: d.today })), field('Driver', select('driver', [['', 'Decide later'], ...d.drivers.map((p) => [p.id, p.name])], '')), field('Email for tracking (optional)', input('email', { type: 'email' })), field('Note for the driver', input('note'))], 'Add stop', async (v) => { await api('/stops', 'POST', { ...v, parcels: Number(v.parcels) }); state.view = 'round'; await state.show() }))
  } },
}

const token = new URLSearchParams(location.search).get('track')
if (token) guard(() => trackPage(token))()
else phone({ root, appName: 'Droprunner', tabs }).show()
