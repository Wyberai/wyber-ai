import { $, h, api, field, input, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { listed: '', 'on route': 'warn', sorted: 'good' }
const map = () => h('div', { class: 'map' }, h('i'), h('i'), h('i'), h('span', {}, '📍'))

const act = (state, path, method = 'POST', body = {}) => guard(async () => { await send(path, method, body); await state.show() })
const row = (e, d, state) => h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', {}, e.what), badge(e.state === 'on route' ? e.who_name : e.late ? 'overdue' : e.stage, e.late ? 'bad' : tone[e.stage])), h('p', { class: 'muted' }, [e.shop, e.state === 'sorted' ? `sorted ${e.done}` : `due ${e.due}`, e.every && `every ${e.every} days`].filter(Boolean).join(' · ')), e.state !== 'sorted' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: act(state, `/errands/${e.id}/sorted`) }, 'Sorted'), e.state === 'listed' && h('button', { onclick: act(state, `/errands/${e.id}/claim`) }, 'I’ll do it'), e.state === 'on route' && (e.who === d.me || state.me.role === 'owner') && h('button', { onclick: act(state, `/errands/${e.id}/release`) }, 'Drop'), h('button', { class: 'ghost', onclick: () => { if (confirm(`Delete ${e.what}?`)) act(state, `/errands/${e.id}`, 'DELETE')() } }, '✕')))

const tabs = {
  round: { label: 'Round', icon: '🚶', async render(state) {
    const d = await api('/errands')
    const due = d.round.flatMap((s) => s.errands)
    const doneToday = d.errands.filter((e) => e.state === 'sorted' && e.done === d.today).length
    return [map(), ring(doneToday, doneToday + due.length, 'sorted today'), ...d.round.map((s, i) => h('div', { class: 'stack' }, h('h2', {}, `${i + 1}. ${s.name}`), h('a', { href: `https://www.openstreetmap.org/search?query=${encodeURIComponent(s.name)}`, target: '_blank', rel: 'noopener' }, 'Find the street'), s.errands.map((e) => row(e, d, state)))), !due.length && sheet('', h('p', {}, 'Nothing on the round.'))]
  } },
  all: { label: 'All', icon: '📋', async render(state) {
    const d = await api('/errands')
    return [sheet('New errand', form([field('What', input('what', { required: true })), field('Shop or place', input('shop')), field('Street', h('input', { name: 'street', required: true, list: 'streets', value: state.street ?? '' })), h('datalist', { id: 'streets' }, d.streets.map((s) => h('option', { value: s.name }))), h('div', { class: 'row' }, field('By', input('due', { type: 'date', value: d.today })), field('Repeat every (days)', input('every', { type: 'number', min: 1 })))], 'Add', async (v) => { state.street = v.street; await send('/errands', 'POST', v); await state.show() })), ...d.errands.map((e) => row(e, d, state))]
  } },
  streets: { label: 'Order', icon: '🗺', async render(state) {
    const d = await api('/errands')
    return [sheet('The order you walk them', d.streets.map((s, i) => h('div', { class: 'row between' }, h('span', {}, `${i + 1}. ${s.name}`), h('span', { class: 'row' }, h('button', { 'aria-label': `${s.name} earlier`, disabled: i === 0, onclick: act(state, `/streets/${s.id}/move`, 'POST', { up: true }) }, '↑'), h('button', { 'aria-label': `${s.name} later`, disabled: i === d.streets.length - 1, onclick: act(state, `/streets/${s.id}/move`, 'POST', { up: false }) }, '↓')))), !d.streets.length && h('p', {}, 'Streets appear as you add errands.'))]
  } },
}

phone({ root: $('#root'), appName: 'Errand Stack', tabs }).show()
