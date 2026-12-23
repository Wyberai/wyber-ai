import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, badge, stat } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { wanted: '', queued: 'warn', tasted: 'good' }
const cone = () => h('div', { class: 'cone' }, h('i'), h('i'), h('i'), h('b'))

function rate(s, state) {
  const mine = s.tastes.find((t) => t.person === state.data.me)
  const x = dialog(s.flavour, form([field('Score, 1 to 10', input('score', { type: 'number', min: 1, max: 10, value: mine?.score ?? 7, required: true })), field('In a few words', input('words', { value: mine?.words ?? '' }))], 'Save', async (v) => { await send(`/scoops/${s.id}/taste`, 'POST', { score: Number(v.score), words: v.words }); x.close(); await state.show() }))
}
function card(s, state) {
  return sheet('', h('div', { class: 'row between' }, h('h2', {}, s.flavour), badge(s.score !== null ? `${s.score}/10` : s.stage, tone[s.stage])), h('p', { class: 'muted' }, `${s.parlour_name}, ${s.town} · added by ${s.added_by}`), s.tastes.map((t) => h('p', {}, `${t.name}: ${t.score}${t.words ? ' · ' + t.words : ''}`)), h('div', { class: 'row' }, s.stage === 'wanted' && h('button', { onclick: guard(async () => { await send(`/scoops/${s.id}/queue`, 'POST', {}); await state.show() }) }, 'In the queue'), h('button', { class: 'primary', onclick: () => rate(s, state) }, 'Tasted it'), !s.tastes.length && h('button', { class: 'ghost', onclick: guard(async () => { await api(`/scoops/${s.id}`, 'DELETE'); await state.show() }) }, 'Remove')))
}

const tabs = {
  list: { label: 'List', icon: '🍦', async render(state) {
    const d = state.data = await api('/map')
    const open = d.scoops.filter((s) => s.stage !== 'tasted').sort((a, b) => (b.stage === 'queued') - (a.stage === 'queued'))
    return [cone(), d.parlours.length ? sheet('Want to try', form([field('Parlour', select('parlour', d.parlours.map((p) => [p.id, `${p.name}, ${p.town}`]), state.parlour ?? d.parlours[0].id)), field('Flavour', input('flavour', { required: true }))], 'Add', async (v) => { state.parlour = v.parlour; await api('/scoops', 'POST', v); await state.show() })) : sheet('', h('p', {}, 'Add a parlour on the Parlours tab.')), ...open.map((s) => card(s, state))]
  } },
  best: { label: 'Best', icon: '🏆', async render(state) {
    const d = state.data = await api('/map')
    return [h('div', { class: 'stats' }, stat('Scoops you tasted', d.count), stat('Flavours', d.flavours)), ...d.board.map((sid, i) => h('div', {}, h('p', { class: 'rank' }, `${i + 1}`), card(d.scoops.find((s) => s.id === sid), state))), !d.board.length && sheet('', h('p', {}, 'Nothing tasted yet.'))]
  } },
  parlours: { label: 'Parlours', icon: '🏪', async render(state) {
    const d = await api('/map')
    return [...d.parlours.map((p) => sheet(p.name, h('p', { class: 'muted' }, `${p.town}${p.season ? ' · ' + p.season : ''}`), h('a', { href: `https://www.openstreetmap.org/search?query=${encodeURIComponent(p.name + ' ' + p.town)}`, target: '_blank', rel: 'noopener' }, 'Find on a map'), h('p', {}, d.scoops.filter((s) => s.parlour === p.id).map((s) => s.flavour).join(', ')))), sheet('Add a parlour', form([field('Name', input('name', { required: true })), field('Town', input('town', { required: true })), field('When open', input('season', { placeholder: 'Easter to October' }))], 'Add', async (v) => { await api('/parlours', 'POST', v); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Scoopmap', tabs }).show()
