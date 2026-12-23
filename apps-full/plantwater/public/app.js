import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const tone = { thirsty: 'bad', soon: 'warn', watered: 'good' }
const pot = () => h('div', { class: 'pot' }, h('span', {}, '🪴'), h('i'))

async function mindPage(token, given) {
  const d = given ?? await api('/public/mind/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.home)), h('main', { class: 'stack' }, pot(), h('p', {}, `Hello ${d.name}. Here is what needs water today, until ${d.to}.`), d.plants.map((p) => sheet(p.name, h('p', { class: 'muted' }, `${p.room}${p.how ? ' · ' + p.how : ''}`), p.done ? badge('done today', 'good') : h('button', { class: 'primary', onclick: guard(async () => mindPage(token, await api(`/public/mind/${token}/water`, 'POST', { plant: p.id }))) }, 'Watered'))), !d.plants.length && sheet('', h('p', {}, 'Nothing today. Thank you.')))))
}

const tabs = {
  water: { label: 'Water', icon: '💧', async render(state) {
    const d = await api('/garden')
    const act = (p, a) => guard(async () => { await send(`/plants/${p.id}/${a}`, 'POST', {}); await state.show() })
    return [pot(), ...d.plants.map((p) => sheet('', h('div', { class: 'row between' }, h('h2', {}, p.name), badge(p.overdue ? `${p.overdue} days late` : p.stage, tone[p.stage])), h('p', { class: 'muted' }, `${p.room} · next ${p.next}${p.how ? ' · ' + p.how : ''}`), p.stage !== 'watered' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: act(p, 'water') }, 'Watered'), h('button', { onclick: act(p, 'damp') }, 'Still damp')), p.history[0] && h('p', { class: 'muted' }, `${p.history[0].what} by ${p.history[0].who}, ${p.history[0].date}`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${p.name}?`)) { await api(`/plants/${p.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))), !d.plants.length && sheet('', h('p', {}, 'Add your first plant.'))]
  } },
  add: { label: 'Add', icon: '＋', async render(state) {
    return sheet('Add a plant', form([field('Name', input('name', { required: true })), field('Room', input('room', { required: true, value: 'Living room' })), field('Water every how many days', input('every', { type: 'number', value: 7, min: 1 })), field('Last watered', input('last', { type: 'date' })), field('How', input('how', { placeholder: 'A mug, from below' }))], 'Add', async (v) => { await api('/plants', 'POST', { ...v, every: Number(v.every) }); state.view = 'water'; await state.show() }))
  } },
  away: { label: 'Away', icon: '🧳', async render(state) {
    const d = await api('/garden')
    if (state.me.role !== 'owner') return sheet('', h('p', {}, 'Only the owner sets up a minder.'))
    return [sheet('Going away?', h('p', { class: 'muted' }, 'A neighbour gets a link showing only what needs water, for those dates.'), form([field('Who is minding', input('name', { required: true })), field('From', input('from', { type: 'date', value: d.today })), field('Back', input('to', { type: 'date', required: true }))], 'Make their link', async (v) => { await api('/minders', 'POST', v); await state.show() })), ...d.minders.map((m) => sheet(m.name, h('p', {}, `${m.from_} to ${m.to_}`), h('input', { value: `${location.origin}/?mind=${m.token}`, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Link' }), h('button', { class: 'ghost', onclick: guard(async () => { await api(`/minders/${m.id}`, 'DELETE'); await state.show() }) }, 'End')))]
  } },
}

const token = new URLSearchParams(location.search).get('mind')
if (token) guard(() => mindPage(token))()
else phone({ root, appName: 'Plantwater', tabs }).show()
