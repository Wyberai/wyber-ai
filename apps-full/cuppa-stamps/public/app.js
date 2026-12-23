import { $, h, api, toast, field, input, select, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const tone = { collecting: '', 'one to go': 'warn', 'free cup': 'good' }

async function joinPage() {
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Cuppa Stamps')), h('main', { class: 'stack' }, h('div', { class: 'cup' }, h('i'), h('i'), '☕'), h('h1', {}, 'Coffee cards that live on your phone'), sheet('Get your card', form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Get my card', async (v) => { const r = await api('/public/join', 'POST', v); if (r.token) location.search = '?card=' + r.token; else toast('You have a card: the link is in your email') })))))
}
async function cardPage(token) {
  const d = await api('/public/card/' + token)
  const card = (c) => h('section', { class: 'card stack punch', style: `--brand:${c.colour}` }, h('div', { class: 'row between' }, h('h2', {}, c.cafe), badge(c.stage, tone[c.stage])), h('div', { class: 'holes' }, Array.from({ length: c.need }, (_, i) => h('span', { class: i < c.stamps ? 'on' : '' }, i < c.stamps ? '☕' : ''))), h('p', { class: 'muted' }, `${c.need - c.stamps} more for: ${c.reward}`), c.free.map((f) => h('div', { class: 'free' }, h('span', {}, c.reward), h('strong', {}, f.code))))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.brand)), h('main', { class: 'stack' }, sheet('', h('p', {}, `${d.name}, show this code at the counter`), h('p', { class: 'code' }, d.code), h('button', { onclick: guard(() => cardPage(token)) }, 'Refresh')), d.cards.map(card))))
}

const tabs = {
  counter: { label: 'Counter', icon: '☕', async render(state) {
    const d = await api('/counter')
    if (!d.cafes.length) return sheet('', h('p', {}, 'Add your cafe on the Cards tab.'))
    const which = () => select('cafe', d.cafes.map((c) => [c.id, c.name]), state.cafe ?? d.cafes[0].id)
    return [sheet('Stamp', form([field('Cafe', which()), field('Customer code', input('code', { required: true, autocapitalize: 'characters' })), field('Cups', input('count', { type: 'number', value: 1, min: 1, max: 6 }))], 'Stamp it', async (v) => { state.cafe = v.cafe; const r = await api('/stamp', 'POST', { ...v, count: Number(v.count) }); toast(r.won ? `${r.name} earned a free cup` : `${r.name}: ${r.stamps} of ${r.need}`); await state.show() })), sheet('Free cup', form([field('Cafe', which()), field('Free cup code', input('code', { required: true }))], 'Redeem', async (v) => { const r = await api('/redeem', 'POST', v); toast(`Pour: ${r.reward}`); await state.show() })), sheet('Lately', d.recent.map((s) => h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${s.name} +${s.count}, ${s.cafe}${s.undone ? ' (undone)' : ''}`), !s.undone && h('button', { class: 'ghost', onclick: guard(async () => { await api(`/stamps/${s.n}/undo`, 'POST', {}); await state.show() }) }, 'Undo'))), !d.recent.length && h('p', { class: 'muted' }, 'No stamps yet.'))]
  } },
  cards: { label: 'Cards', icon: '🎟', async render(state) {
    const d = await api('/counter')
    return [...d.cafes.map((c) => sheet(c.name, h('p', {}, `${c.need} stamps: ${c.reward}`), h('p', { class: 'muted' }, `${c.holders} cards · ${c.stamps} stamps · ${c.given} free cups had, ${c.waiting} waiting`))), sheet('Customers join at', h('input', { value: `${location.origin}/?join`, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Join link' })), state.me.role === 'owner' && sheet('Add or change a card', form([field('Cafe', input('name', { required: true })), field('Stamps needed', input('need', { type: 'number', value: 9, min: 3, max: 20 })), field('Reward', input('reward', { required: true, value: 'Any coffee free' })), field('Colour', input('colour', { type: 'color', value: '#8a4b1f' }))], 'Save card', async (v) => { await api('/cafes', 'POST', { ...v, need: Number(v.need) }); await state.show() }))]
  } },
}

const q = new URLSearchParams(location.search)
if (q.has('join')) guard(joinPage)()
else if (q.has('card')) guard(() => cardPage(q.get('card')))()
else phone({ root, appName: 'Cuppa Stamps', tabs }).show()
