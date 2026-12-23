import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const paws = () => h('div', { class: 'paws', 'aria-hidden': 'true' }, Array.from({ length: 6 }, (_, i) => h('span', { style: `--i:${i}; left:${6 + i * 15}%; top:${i % 2 ? 6 : 30}px` }, '🐾')))
const tone = { due: '', missed: 'warn', done: 'good' }
const pickPet = (d, state) => { const s = select('pet', d.pets.map((p) => [p.id, p.name]), state.pet ?? d.pets[0].id); s.addEventListener('change', () => { state.pet = s.value; state.show() }); return s }
const current = (d, state) => d.pets.find((p) => p.id === state.pet) ?? d.pets[0]
const addPet = (state) => sheet('Add a pet', form([field('Name', input('name', { required: true })), field('Kind', input('kind', { required: true, placeholder: 'Dog, cat, rabbit' })), field('How they are fed', input('food')), field('Vet and phone', input('vet'))], 'Add', async (v) => { await api('/pets', 'POST', v); await state.show() }))

const tabs = {
  today: { label: 'Today', icon: '🐾', async render(state) {
    const d = await api('/home')
    const tick = (r, undo) => guard(async () => { await send(`/routine/${r.id}/tick`, 'POST', { undo }); await state.show() })
    return [paws(), ...d.pets.map((p) => sheet(p.name, p.today.map((r) => h('div', { class: 'row between job' }, h('span', {}, `${r.at} ${r.label}`, r.by && h('small', { class: 'muted' }, ` ${r.by}, ${r.time}`)), h('span', { class: 'row' }, badge(r.stage, tone[r.stage]), r.stage === 'done' ? h('button', { class: 'ghost', onclick: tick(r, true) }, 'Undo') : h('button', { class: 'primary', 'aria-label': `${r.label} done`, onclick: tick(r) }, '✓')))), p.dues.filter((x) => x.soon).map((x) => h('p', { class: x.overdue ? 'error' : 'muted' }, `${x.label} due ${x.due}`)))), !d.pets.length && addPet(state)]
  } },
  health: { label: 'Health', icon: '💊', async render(state) {
    const d = await api('/home')
    if (!d.pets.length) return [addPet(state)]
    const p = current(d, state)
    const post = (path, body = {}) => guard(async () => { await api(path, 'POST', body); await state.show() })
    return [pickPet(d, state), sheet('Coming due', p.dues.map((x) => h('div', { class: 'row between' }, h('span', { class: x.overdue ? 'error' : '' }, `${x.label} · ${x.due}${x.every ? ` · every ${x.every} days` : ''}`), h('button', { onclick: post(`/dues/${x.id}/done`) }, 'Given'))), form([field('What', input('label', { required: true, placeholder: 'Flea treatment' })), h('div', { class: 'row' }, field('Due', input('due', { type: 'date', required: true })), field('Repeat (days)', input('every', { type: 'number', min: 1 })))], 'Remind us', async (v) => { await api(`/pets/${p.id}/dues`, 'POST', v); await state.show() })), p.weights.length > 1 && bars('Weight, kg', p.weights.map((w) => ({ name: w.date.slice(5), value: w.grams / 1000 }))), sheet('Note for the vet', form([field('What happened', input('note')), field('Weight, kg', input('kg', { type: 'number', step: '0.01' }))], 'Save note', async (v) => { await send(`/pets/${p.id}/notes`, 'POST', v); await state.show() })), ...p.notes.map((n) => h('div', { class: 'card' }, h('small', { class: 'muted' }, `${n.date} · ${n.who}`), h('p', {}, [n.note, n.grams && `${n.grams / 1000} kg`].filter(Boolean).join(' · '))))]
  } },
  pets: { label: 'Pets', icon: '🐶', async render(state) {
    const d = await api('/home')
    return [...d.pets.map((p) => sheet(`${p.name} · ${p.kind}`, p.food && h('p', {}, p.food), p.vet && h('p', { class: 'muted' }, p.vet), p.today.map((r) => h('div', { class: 'row between' }, `${r.at} ${r.label}`, h('button', { class: 'ghost', 'aria-label': `Remove ${r.label}`, onclick: guard(async () => { await api(`/routine/${r.id}`, 'DELETE'); await state.show() }) }, '✕'))), form([h('div', { class: 'row' }, field('New daily job', input('label', { required: true })), field('At', input('at', { type: 'time', required: true })))], 'Add job', async (v) => { await api(`/pets/${p.id}/routine`, 'POST', v); await state.show() }), h('a', { href: `/?sitter=${p.share}`, target: '_blank' }, 'Page for a sitter'), state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${p.name} and their diary?`)) { await api(`/pets/${p.id}`, 'DELETE'); await state.show() } }) }, 'Remove pet'))), addPet(state)]
  } },
}

async function sitter(token) {
  const d = await api('/public/sitter/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `Looking after ${d.name}`)), h('main', { class: 'stack' }, paws(), sheet('Feeding', h('p', {}, d.food || 'Ask the owner.')), sheet('Vet', h('p', {}, d.vet || 'Ask the owner.')), sheet('Today', d.today.map((r) => h('div', { class: 'row between' }, `${r.at} ${r.label}`, badge(r.stage === 'done' ? `done ${r.time}` : r.stage, tone[r.stage])))))))
}

const token = new URLSearchParams(location.search).get('sitter')
if (token) guard(() => sitter(token))()
else phone({ root, appName: 'Petdiary', tabs }).show()
