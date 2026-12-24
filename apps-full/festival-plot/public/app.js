import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const lights = () => h('div', { class: 'show' }, Array.from({ length: 5 }, (_, i) => h('i', { style: `--i:${i}; left:${4 + i * 23}%` })), h('b'), h('span', {}, '🎪'))
const dayName = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
const byDay = (acts, draw) => [...new Set(acts.map((a) => a.day))].flatMap((d) => [h('h2', {}, dayName(d)), ...acts.filter((a) => a.day === d).map(draw)])
const title = (a) => h('div', {}, h('strong', {}, a.name), h('p', { class: 'muted' }, `${a.from}–${a.to} · ${a.stage}`))

async function friendPage(token, mine = false, given) {
  const d = given ?? await api('/public/friend/' + token)
  const act = (a, what) => guard(async () => friendPage(token, mine, await api('/public/friend/' + token, 'POST', { act: a.id, what })))
  const list = mine ? d.acts.filter((a) => a.picked) : d.acts
  const card = (a) => sheet('', h('div', { class: 'row between' }, title(a), a.status && badge(a.status, a.status === 'clash' ? 'bad' : a.status === 'seen' ? 'good' : 'warn')), a.clash.length > 0 && h('p', { class: 'error' }, `Clashes with ${a.clash.join(', ')}`), a.friends.length > 0 && h('p', { class: 'muted' }, `Also going: ${a.friends.join(', ')}`), h('div', { class: 'row' }, h('button', { class: a.picked && !a.must ? 'primary' : '', 'aria-pressed': String(a.picked && !a.must), onclick: act(a, a.picked && !a.must ? 'drop' : 'want') }, 'Want'), h('button', { class: a.must ? 'primary' : '', 'aria-pressed': String(a.must), onclick: act(a, a.must ? 'drop' : 'must') }, 'Must see'), a.over && !a.seen && h('button', { onclick: act(a, 'seen') }, 'Saw it')))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.festival} · ${d.name}`)), h('main', { class: 'stack' }, lights(), h('div', { class: 'row' }, h('button', { class: mine ? '' : 'primary', onclick: guard(() => friendPage(token, false)) }, 'Line-up'), h('button', { class: mine ? 'primary' : '', onclick: guard(() => friendPage(token, true)) }, 'My plan')), h('p', { class: 'muted' }, `Clashes allow ${d.walk} minutes to walk between stages.`), ...byDay(list, card), !list.length && sheet('', h('p', {}, mine ? 'Pick some acts first.' : 'No set times yet.')))))
}

function joinPage() {
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Festival Plot')), h('main', { class: 'stack' }, lights(), sheet('Join the group', form([field('Your name', input('name', { required: true }))], 'Get my plan link', async (v) => { const r = await api('/public/join', 'POST', v); location.href = `/?f=${r.token}` }), h('p', { class: 'muted' }, 'Save the next page to your home screen.')))))
}

const tabs = {
  lineup: { label: 'Line-up', icon: '🎶', async render(state) {
    const d = await api('/lineup')
    return [lights(), sheet('', h('a', { href: '/?join', target: '_blank' }, 'Friends join here')), ...byDay(d.acts, (a) => sheet('', h('div', { class: 'row between' }, title(a), h('button', { class: 'ghost', 'aria-label': `Remove ${a.name}`, onclick: guard(async () => { if (confirm(`Remove ${a.name}?`)) { await api(`/acts/${a.id}`, 'DELETE'); await state.show() } }) }, '✕')), a.fans.length > 0 && h('p', { class: 'muted' }, `${a.fans.length} want this: ${a.fans.join(', ')}`))), !d.acts.length && sheet('', h('p', {}, 'Add the set times from the Add tab.'))]
  } },
  add: { label: 'Add', icon: '➕', async render(state) {
    return [sheet('Add a set', form([field('Act', input('name', { required: true })), field('Stage', input('stage', { required: true, value: state.stage ?? '' })), field('Festival day', input('date', { type: 'date', required: true, value: state.date ?? '' })), h('div', { class: 'row' }, field('From', input('from', { type: 'time', required: true })), field('To', input('to', { type: 'time', required: true })))], 'Add to line-up', async (v) => { state.stage = v.stage; state.date = v.date; await send('/acts', 'POST', v); await state.show() }))]
  } },
  group: { label: 'Group', icon: '🧑‍🤝‍🧑', async render(state) {
    const d = await api('/lineup')
    return [sheet(`${d.friends.length} friends`, d.friends.map((f) => h('div', { class: 'row between' }, f.name, state.me.role === 'owner' && h('button', { class: 'ghost', 'aria-label': `Remove ${f.name}`, onclick: guard(async () => { await api(`/friends/${f.id}`, 'DELETE'); await state.show() }) }, '✕')))), sheet('Most wanted', d.acts.filter((a) => a.fans.length).sort((a, b) => b.fans.length - a.fans.length).slice(0, 8).map((a) => h('p', {}, `${a.name} · ${a.fans.length}`)))]
  } },
}

const q = new URLSearchParams(location.search)
if (q.has('f')) guard(() => friendPage(q.get('f')))()
else if (q.has('join')) joinPage()
else phone({ root, appName: 'Festival Plot', tabs }).show()
