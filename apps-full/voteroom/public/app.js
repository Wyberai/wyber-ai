import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet, ring } from '/phone.js'

const root = $('#root')
const tone = { proposed: '', shortlisted: 'warn', chosen: 'good' }
const box = () => h('div', { class: 'urn' }, h('i'), h('i'), h('i'), h('b'))

async function ballotPage(token, given, picks) {
  const d = given ?? await api('/public/ballot/' + token)
  const order = picks ?? [...d.ranking]
  const again = (next) => guard(() => ballotPage(token, d, next))
  const body = d.state === 'suggesting' ? sheet('Suggest an option', d.options.map((o) => h('p', {}, o.label)), form([field('Your idea', input('label', { required: true }))], 'Suggest', async (v) => ballotPage(token, await api(`/public/ballot/${token}/suggest`, 'POST', v))))
    : d.state === 'voting' ? sheet('Tap in order of preference', d.options.map((o) => { const at = order.indexOf(o.id); return h('button', { class: at >= 0 ? 'primary wide' : 'wide', onclick: again(at >= 0 ? order.filter((x) => x !== o.id) : [...order, o.id]) }, at >= 0 ? `${at + 1}. ${o.label}` : o.label) }), h('button', { class: 'primary', disabled: !order.length, onclick: guard(async () => ballotPage(token, await api(`/public/ballot/${token}`, 'POST', { ranking: order }))) }, d.ranking.length ? 'Change my vote' : 'Cast my vote'), d.ranking.length > 0 && h('p', { class: 'muted' }, 'Your vote is in.'))
    : sheet('Decided', h('p', { class: 'verdict' }, d.winner ?? 'No result'))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.group} · ${d.name}`)), h('main', { class: 'stack' }, box(), h('h2', {}, d.question), h('p', { class: 'muted' }, `${d.cast} of ${d.of} have voted`), body, h('button', { class: 'ghost', onclick: guard(() => ballotPage(token)) }, 'Refresh'))))
}

const tabs = {
  rooms: { label: 'Rooms', icon: '🗳', async render(state) {
    const d = await api('/rooms')
    const act = (r, path, body = {}) => guard(async () => { await api(`/rooms/${r.id}${path}`, 'POST', body); await state.show() })
    return [box(), ...d.rooms.map((r) => { const picked = new Set(state.picked?.[r.id] ?? []); return sheet('', h('div', { class: 'row between' }, h('h2', {}, r.question), badge(r.stage, tone[r.stage])), r.state === 'suggesting' && h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Tick the shortlist, then open the vote.'), r.options.map((o) => h('label', { class: 'row' }, h('input', { type: 'checkbox', value: o.id, checked: picked.has(o.id), onchange: (e) => { e.target.checked ? picked.add(o.id) : picked.delete(o.id); (state.picked ??= {})[r.id] = [...picked] } }), `${o.label} (${o.by_})`)), form([field('Add an option', input('label', { required: true }))], 'Add', async (v) => act(r, '/options', v)()), h('button', { class: 'primary', onclick: () => act(r, '/open', { options: state.picked?.[r.id] ?? [] })() }, 'Open the vote')), r.state !== 'suggesting' && ring(r.voters.filter((v) => v.voted).length, r.voters.length, 'voted'), r.state === 'voting' && h('button', { class: 'primary', onclick: act(r, '/close') }, 'Count the votes'), r.state === 'decided' && h('div', {}, h('p', { class: 'verdict' }, r.winner_label ?? 'No result'), r.rounds.map((round, i) => h('p', { class: 'muted' }, `Round ${i + 1}: ` + Object.entries(round).map(([oid, n]) => `${r.options.find((o) => o.id === oid).label} ${n}`).join(', ')))), h('p', {}, r.voters.map((v) => h('a', { class: 'link', href: `/?ballot=${v.token}`, target: '_blank' }, `${v.voted ? '✓ ' : ''}${v.name}`))), state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this room?')) { await api(`/rooms/${r.id}`, 'DELETE'); await state.show() } }) }, 'Delete')) }), !d.rooms.length && sheet('', h('p', {}, 'Ask the first question.'))]
  } },
  ask: { label: 'Ask', icon: '➕', async render(state) {
    return [sheet('Ask the group', form([field('The question', input('question', { required: true, placeholder: 'Where do we eat on Friday?' })), field('Who votes, one a line', h('textarea', { name: 'voters', rows: 4, required: true }))], 'Open the room', async (v) => { await api('/rooms', 'POST', v); await state.show() })), sheet('', h('p', { class: 'muted' }, 'Each person gets their own link from the Rooms tab. They can suggest, then rank the shortlist.'))]
  } },
}

const token = new URLSearchParams(location.search).get('ballot')
if (token) guard(() => ballotPage(token))()
else phone({ root, appName: 'Voteroom', tabs }).show()
