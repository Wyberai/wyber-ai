import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const NEXT = { needed: 'found', found: 'packed', packed: 'needed' }
const tone = { needed: 'bad', found: 'warn', packed: 'good' }

const tabs = {
  pack: { label: 'Pack', icon: '🧳', async render(state) {
    const d = await api('/bags')
    const t = d.trips.find((x) => x.id === state.trip) ?? d.trips.find((x) => x.leaves >= d.today) ?? d.trips[0]
    if (!t) return [h('div', { class: 'case' }, '🧳'), sheet('', h('p', {}, 'Plan a trip on the Trips tab.'))]
    const set = (x, body) => guard(async () => { await send(`/things/${x.id}`, 'POST', body); await state.show() })
    return [h('h2', {}, t.name), h('p', { class: 'muted' }, t.daysAway > 0 ? `${t.daysAway} days to go · ${t.nights} nights` : t.daysAway === 0 ? 'Leaving today' : 'Been and gone'), ring(t.packed, t.things.length, 'packed'), t.daysAway <= 1 && t.daysAway >= 0 && t.missing.length > 0 && sheet('Do not leave without', h('p', { class: 'error' }, t.missing.join(', '))), ...t.things.map((x) => { const who = select('who', [['', 'Anyone'], ...d.people.map((p) => [p.id, p.name])], x.who ?? ''); who.addEventListener('change', () => set(x, { who: who.value })()); return h('div', { class: 'card thing ' + x.state }, h('button', { class: 'tick', 'aria-label': `${x.name}: ${x.state}, tap for ${NEXT[x.state]}`, onclick: set(x, { state: NEXT[x.state] }) }, x.state === 'packed' ? '✓' : x.state === 'found' ? '◐' : ''), h('div', { class: 'grow' }, h('strong', {}, `${x.qty > 1 ? x.qty + ' × ' : ''}${x.name}${x.vital ? ' ★' : ''}`), badge(x.state, tone[x.state])), d.people.length > 1 && who, h('button', { class: 'ghost', 'aria-label': `Remove ${x.name}`, onclick: guard(async () => { await api(`/things/${x.id}`, 'DELETE'); await state.show() }) }, '✕')) }), sheet('', form([field('Add something', input('name', { required: true }))], 'Add', async (v) => { await api(`/trips/${t.id}/things`, 'POST', v); await state.show() }))]
  } },
  trips: { label: 'Trips', icon: '🗺', async render(state) {
    const d = await api('/bags')
    return [sheet('Plan a trip', form([field('Where to', input('name', { required: true })), field('Leaving', input('leaves', { type: 'date', value: d.today })), field('Nights', input('nights', { type: 'number', value: 3, min: 0 })), h('div', { class: 'row' }, d.kits.map((k, i) => h('label', { class: 'row' }, input('k_' + k.id, { type: 'checkbox', checked: i === 0 }), k.name)))], 'Make the list', async (v) => { const r = await api('/trips', 'POST', { name: v.name, leaves: v.leaves, nights: Number(v.nights), kits: d.kits.filter((k) => v['k_' + k.id]).map((k) => k.id) }); state.trip = r.id; state.view = 'pack'; await state.show() })), ...d.trips.map((t) => sheet('', h('div', { class: 'row between' }, h('strong', {}, t.name), h('span', { class: 'muted' }, `${t.leaves} · ${t.packed}/${t.things.length}`)), h('div', { class: 'row' }, h('button', { onclick: guard(async () => { state.trip = t.id; state.view = 'pack'; await state.show() }) }, 'Open'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Delete ${t.name}?`)) { await api(`/trips/${t.id}`, 'DELETE'); await state.show() } }) }, 'Delete'))))]
  } },
  kits: { label: 'Kits', icon: '🧰', async render(state) {
    const d = await api('/bags')
    return [...d.kits.map((k) => sheet(k.name, h('p', { class: 'muted' }, k.things.join(', ')))), sheet('Add or replace a kit', form([field('Kit name', input('name', { required: true })), field('Things, separated by commas. End with /night or !', input('things', { required: true }))], 'Save kit', async (v) => { await api('/kits', 'POST', { name: v.name, things: v.things.split(',').map((s) => s.trim()).filter(Boolean) }); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Packlist', tabs }).show()
