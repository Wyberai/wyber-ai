import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, adminCards, shell } from '/ui.js'

const root = $('#root')
let pick = null, date = null
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const tone = { scheduled: '', 'en route': 'warn', collected: 'good', missed: 'bad' }

const actions = (p, reasons, send) => ['scheduled', 'en route'].includes(p.stage) && h('div', { class: 'row' }, p.stage === 'scheduled' && h('button', { onclick: guard(() => send({ stage: 'en route' })) }, 'On the way'), h('button', { class: 'primary', onclick: () => { const d = dialog(p.name, form([field('Weight, kg', input('kg', { type: 'number', min: 0, required: true }))], 'Collected', async (v) => { d.close(); await send({ stage: 'collected', kg: Number(v.kg) }) })) } }, 'Collected'), h('button', { onclick: () => { const d = dialog(p.name, form([field('Why', select('reason', reasons.map((r) => [r, r]), reasons[0])), field('Note', input('note'))], 'Mark missed', async (v) => { d.close(); await send({ stage: 'missed', ...v }) })) } }, 'Missed'))
const stop = (p, i, reasons, send) => h('li', { class: p.stage.replace(' ', '-') }, h('span', { class: 'node' }, i + 1), h('div', { class: 'stack' }, h('div', { class: 'row' }, h('b', {}, p.name), badge(p.stage, tone[p.stage]), p.extra ? badge('extra visit', 'warn') : null), h('small', {}, `${p.address} · ${p.bins} × ${p.waste}${p.kg != null ? ` · ${p.kg} kg` : ''}${p.reason ? ' · ' + p.reason : ''}`), actions(p, reasons, send)))

const screens = {
  today: { label: 'Rounds', async render(state) {
    const d = await api('/rounds')
    pick ??= d.rounds.find((r) => r.weekday === new Date(d.today + 'T12:00:00').getDay())?.id ?? d.rounds[0]?.id
    date ??= d.today
    const stops = pick ? await api(`/sheet?round=${encodeURIComponent(pick)}&date=${date}`) : []
    const round = d.rounds.find((r) => r.id === pick)
    const done = stops.filter((s) => s.stage === 'collected').length
    return [head('Rounds', d.rounds.length > 0 && select('round', d.rounds.map((r) => [r.id, `${r.name} (${DAYS[r.weekday]})`]), pick), input('date', { type: 'date', value: date, onchange: guard(async (e) => { date = e.target.value; await state.show() }) }), d.rounds.length > 0 && h('button', { onclick: guard(async () => { pick = $('select[name=round]').value; await state.show() }) }, 'Show')), round && h('div', { class: 'row' }, h('a', { href: '/?driver=' + round.token, target: '_blank' }, 'Driver’s page'), h('span', {}, `${done} of ${stops.length} collected`)), h('div', { class: 'progress' }, h('i', { style: `width:${stops.length ? done / stops.length * 100 : 0}%` })), h('ol', { class: 'route' }, stops.map((p, i) => stop(p, i, d.reasons, async (body) => { await api('/pickups/' + p.id, 'POST', body); await state.show() }))), !stops.length && h('p', { class: 'muted' }, 'No stops for that round on that day.')]
  } },
  customers: { label: 'Customers', async render(state) {
    const d = await api('/rounds')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const add = () => { if (!d.rounds.length) return toast('Add a round in Settings first', 'bad'); const x = dialog('New customer', form([field('Name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Email', input('email', { type: 'email', required: true })), h('div', { class: 'row' }, field('Round', select('round', d.rounds.map((r) => [r.id, `${r.name} (${DAYS[r.weekday]})`]), d.rounds[0].id)), field('First collection', input('start', { type: 'date', required: true }))), h('div', { class: 'row' }, field('Bins', input('bins', { type: 'number', value: 1 })), field('Waste', input('waste', { value: 'General' })), field('Every N weeks', input('weeks', { type: 'number', value: 1 })))], 'Add', async (v) => { await api('/sites', 'POST', { ...v, bins: Number(v.bins), weeks: Number(v.weeks) }); x.close(); await state.show() })) }
    const extra = (s) => () => { const x = dialog('Extra visit: ' + s.name, form([field('Date', input('date', { type: 'date', value: d.today, min: d.today }))], 'Add', async (v) => { x.close(); await post(`/sites/${s.id}/extra`, v) })) }
    return [head('Customers', h('button', { class: 'primary', onclick: add }, 'New customer')), table(['Round', '#', 'Customer', 'Bins', 'Frequency', ''], d.sites.map((s) => tr([s.round_name, s.seq, h('a', { href: '/?site=' + s.token, target: '_blank' }, s.name), `${s.bins} × ${s.waste}`, s.weeks === 1 ? 'weekly' : `every ${s.weeks} weeks`, h('div', { class: 'row' }, h('button', { onclick: guard(() => post(`/sites/${s.id}/up`)) }, '↑'), h('button', { onclick: extra(s) }, 'Extra'), state.me.role === 'owner' && h('button', { onclick: guard(async () => { if (confirm(`Stop collecting from ${s.name}?`)) await post(`/sites/${s.id}/stop`) }) }, 'Stop'))])), 'No customers yet.')]
  } },
  report: { label: 'Report', async render() {
    const r = await api('/report')
    return [head('Last 28 days'), h('div', { class: 'stats' }, stat('Collected', r.collected), stat('Missed', r.missed), stat('Success', r.rate == null ? '—' : r.rate + '%'), stat('Weight', `${r.kg} kg`)), h('div', { class: 'split' }, bars('Why stops were missed', r.reasons.map((x) => ({ name: x.why, value: x.n }))), bars('Weight by type, kg', r.waste.map((x) => ({ name: x.waste, value: x.kg }))))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a round'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Day', select('weekday', DAYS.map((n, i) => [i, n]), 1)))], 'Add', async (v) => { await api('/rounds', 'POST', { name: v.name, weekday: Number(v.weekday) }); toast('Added') })), await adminCards(state.show))]
  } },
}

async function driverPage(token, given) {
  const d = given ?? await api('/public/driver/' + token)
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.round), h('p', {}, d.date), h('ol', { class: 'route' }, d.stops.map((p, i) => stop(p, i, d.reasons, async (body) => driverPage(token, await api('/public/driver/' + token, 'POST', { id: p.id, ...body }))))), !d.stops.length && h('p', {}, 'No stops today.')))
}
async function sitePage(token) {
  const s = await api('/public/site/' + token)
  const missed = s.history[0]?.stage === 'missed'
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, s.company), h('h1', {}, s.name), h('p', {}, `${s.address} · ${s.bins} × ${s.waste}`), h('b', {}, s.next ? `Next collection ${s.next}` : 'No collection scheduled'), missed && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/public/site/' + token, 'POST', {}); toast('Return visit ' + r.date); await sitePage(token) }) }, 'Ask for a return visit'), table(['Date', 'Result', 'Detail'], s.history.map((h_) => tr([h_.date, badge(h_.stage, tone[h_.stage]), h_.kg != null ? h_.kg + ' kg' : h_.reason])), 'No history yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Waste Route', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('driver') ? driverPage(q.get('driver')) : q.has('site') ? sitePage(q.get('site')) : app.show()))()
