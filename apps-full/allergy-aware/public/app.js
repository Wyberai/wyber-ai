import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const tone = { clear: 'good', ask: 'warn', no: 'bad' }
const word = { clear: 'clear', ask: 'ask: may contain', no: 'not safe' }
const plate = () => h('div', { class: 'plate' }, h('span', {}, '✓'))
const ticks = (name, all, on = []) => h('fieldset', {}, h('legend', {}, name === 'traces' ? 'May contain' : name === 'contains' ? 'Contains' : 'Avoids'), all.map((a) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name, value: a, checked: on.includes(a) }), a)))
const chosen = (root, name) => [...root.querySelectorAll(`input[name="${name}"]:checked`)].map((x) => x.value)
const load = (state) => api(`/table?who=${(state.who ?? []).join(',')}`)

function dishDialog(p, d, state) {
  const body = h('div', {})
  const x = dialog(`A dish at ${p.name}`, body)
  body.append(form([field('Dish', input('name', { required: true })), ticks('contains', d.allergens), ticks('traces', d.allergens)], 'Save dish', async (v) => { await api(`/places/${p.id}/dishes`, 'POST', { name: v.name, contains: chosen(body, 'contains'), traces: chosen(body, 'traces') }); x.close(); await state.show() }))
}

const tabs = {
  eat: { label: 'Eat', icon: '🍽', async render(state) {
    const d = await load(state)
    const toggle = (eid) => guard(async () => { const w = new Set(state.who ?? []); w.has(eid) ? w.delete(eid) : w.add(eid); state.who = [...w]; await state.show() })
    return [plate(), d.eaters.length > 1 && sheet('Who is coming', h('div', { class: 'row' }, d.eaters.map((e) => h('button', { class: state.who?.includes(e.id) ? 'primary' : '', onclick: toggle(e.id) }, e.name))), h('p', { class: 'muted' }, state.who?.length ? '' : 'Nobody picked, so checking for everyone.')), ...d.places.map((p) => sheet('', h('div', { class: 'row between' }, h('h2', {}, p.name), badge(p.stage)), h('p', { class: p.stale ? 'error' : 'muted' }, [p.town, p.asked ? (p.stale ? `Last asked ${p.asked}. Ask again.` : `Asked ${p.asked}`) : 'Not asked yet', p.note].filter(Boolean).join(' · ')), p.dishes.map((x) => h('div', { class: 'row between' }, h('span', {}, x.name), badge(word[x.verdict] + (x.hit.length || x.risk.length ? ` ${[...x.hit, ...x.risk].join(', ')}` : ''), tone[x.verdict]))), h('div', { class: 'row' }, h('button', { onclick: () => dishDialog(p, d, state) }, 'Add dish'), p.stage !== 'suggested' && h('button', { onclick: guard(async () => { await api(`/places/${p.id}/visit`, 'POST', { note: prompt('How did it go?') ?? '' }); await state.show() }) }, 'We went'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${p.name}?`)) { await api(`/places/${p.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))), sheet('Add a place', form([field('Name', input('name', { required: true })), field('Town', input('town'))], 'Add place', async (v) => { await api('/places', 'POST', v); await state.show() }))]
  } },
  card: { label: 'Card', icon: '🪪', async render(state) {
    const d = await load(state)
    return d.card.length ? [h('div', { class: 'kitchen' }, h('p', {}, 'PLEASE TELL THE CHEF'), d.card.map((c) => h('div', {}, h('h2', {}, c.name), h('p', { class: 'big' }, `Cannot eat: ${c.avoids.join(', ')}`))), h('p', {}, 'Please check ingredients and cross-contact. Thank you.')), h('p', { class: 'muted' }, 'Show this screen to the person taking your order. The records here may be out of date.')] : [sheet('', h('p', {}, 'Add people and what they avoid on the People tab.'))]
  } },
  people: { label: 'People', icon: '👥', async render(state) {
    const d = await load(state)
    const box = h('div', {})
    box.append(form([field('Name', input('name', { required: true })), ticks('avoids', d.allergens)], 'Save person', async (v) => { await api('/eaters', 'POST', { name: v.name, avoids: chosen(box, 'avoids') }); await state.show() }))
    return [...d.eaters.map((e) => h('div', { class: 'card row between' }, h('span', {}, `${e.name}: ${e.avoids.join(', ') || 'nothing'}`), h('button', { class: 'ghost', 'aria-label': `Remove ${e.name}`, onclick: guard(async () => { if (confirm(`Remove ${e.name}?`)) { await api(`/eaters/${e.id}`, 'DELETE'); await state.show() } }) }, '✕'))), sheet('Add or change a person', box)]
  } },
}

phone({ root: $('#root'), appName: 'Allergy Aware', tabs }).show()
