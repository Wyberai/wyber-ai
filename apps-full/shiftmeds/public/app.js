import { $, h, api, field, input, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const pulse = () => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 300 60'); svg.setAttribute('class', 'ecg'); svg.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', 'M0 30H60L70 18L80 46L90 6L100 54L110 30H180L190 18L200 46L210 6L220 54L230 30H300'); svg.append(p); return svg }
const tone = { pending: '', flagged: 'bad', checked: 'good' }

const tabs = {
  round: { label: 'Round', icon: '🩺', async render(state) {
    const d = await api('/ward')
    const r = d.round
    const post = (path, body) => guard(async () => { await send(path, 'POST', body); await state.show() })
    if (!r) return [pulse(), sheet(`Start the ${d.shift} round`, form([field('Bed numbers', input('beds', { required: true, placeholder: '1 2 3 4 B12' }))], 'Start', async (v) => { await api('/rounds', 'POST', v); await state.show() }), h('p', { class: 'muted' }, 'Bed numbers only. Do not put names or anything that identifies a patient in this app.'))]
    return [pulse(), r.signed ? sheet('', h('p', {}, `${r.shift} round signed off by ${r.signed}.`)) : ring(r.done, r.beds.length, `${r.shift} shift, beds checked`), ...r.beds.map((b) => h('details', { class: 'card', open: state.bed === b.id, ontoggle: (e) => { if (e.target.open) state.bed = b.id } }, h('summary', {}, h('strong', {}, `Bed ${b.bed}`), ' ', badge(b.stage, tone[b.stage]), h('small', { class: 'muted' }, b.left ? ` ${b.left} to do` : '')), b.flag && h('p', { class: b.answer ? 'muted' : 'error' }, `⚑ ${b.flag}${b.answer ? ` → ${b.answer}` : ''}`), d.items.map((i) => h('label', { class: 'row tickline' }, h('input', { type: 'checkbox', checked: b.ticks.includes(i.label), disabled: !!r.signed, onchange: post(`/beds/${b.id}/tick`, { label: i.label }) }), i.label)), !r.signed && h('div', { class: 'row' }, h('button', { onclick: () => { const flag = prompt(`Bed ${b.bed}: what needs attention?`); if (flag) post(`/beds/${b.id}/flag`, { flag })() } }, 'Flag'), b.open && h('button', { class: 'primary', onclick: () => { const answer = prompt('What was done?'); if (answer) post(`/beds/${b.id}/flag`, { answer })() } }, 'Answer flag')))), !r.signed && h('button', { class: 'primary', onclick: () => { const carry = r.open ? confirm(`Hand over ${r.open} open flag(s) to the next round?`) : false; post(`/rounds/${r.id}/sign`, { carry })() } }, 'Sign off and hand over')]
  } },
  log: { label: 'History', icon: '📋', async render() {
    const d = await api('/ward')
    return [...d.history.map((r) => sheet(`${r.date} · ${r.shift}`, h('p', {}, `${r.done} of ${r.beds.length} beds checked · signed by ${r.signed}`), r.beds.filter((b) => b.flag).map((b) => h('p', { class: 'muted' }, `Bed ${b.bed}: ${b.flag}${b.answer ? ` → ${b.answer}` : ' (handed over)'}`)))), !d.history.length && sheet('', h('p', {}, 'No signed rounds yet.'))]
  } },
  list: { label: 'List', icon: '✏️', async render(state) {
    const d = await api('/ward')
    const own = state.me.role === 'owner'
    return [sheet('The checklist', d.items.map((i) => h('div', { class: 'row between' }, i.label, own && h('button', { class: 'ghost', 'aria-label': `Remove ${i.label}`, onclick: guard(async () => { await api(`/items/${i.id}`, 'DELETE'); await state.show() }) }, '✕'))), own && form([field('Add an item', input('label', { required: true }))], 'Add', async (v) => { await api('/items', 'POST', v); await state.show() })), sheet('', h('p', { class: 'muted' }, 'A memory aid for staff. It is not a medical record, a drug chart or a substitute for one.'))]
  } },
}

phone({ root: $('#root'), appName: 'Shiftmeds', tabs }).show()
