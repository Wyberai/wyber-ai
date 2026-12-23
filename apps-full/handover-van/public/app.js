import { $, h, api, field, input, select, form, toast } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const road = () => h('div', { class: 'road' }, h('span', {}, '🚐'), h('i'))
const shrink = (file) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 700 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.7)) }; img.onerror = () => reject(new Error('That is not a picture')); img.src = URL.createObjectURL(file) })
const tone = { unchecked: 'warn', defect: 'bad', OK: 'good' }
const defect = (d, extra) => h('div', { class: 'fault' }, h('p', {}, h('strong', {}, d.area), ` · ${d.what}`, d.serious ? badge('serious', 'bad') : null), h('small', { class: 'muted' }, `${d.found} · ${d.by_}`), d.photo && h('img', { src: d.photo, alt: d.what, class: 'photo' }), extra)

function walkForm(v, d, state) {
  const answers = {}, found = []
  const list = h('div', {})
  const draw = () => list.replaceChildren(...found.map((f) => h('p', { class: 'error' }, `${f.area}: ${f.what}${f.serious ? ' (serious)' : ''}`)))
  const note = (check) => { const what = prompt(check ? `${check}: what is wrong?` : 'What did you find?'); if (!what) return false; const area = select('area', d.areas.map((a) => [a, a]), 'front'); const file = input('file', { type: 'file', accept: 'image/*' }); const serious = input('serious', { type: 'checkbox' }); const item = sheet(what, field('Where', area), h('label', { class: 'row' }, serious, 'Serious: not safe to drive'), field('Photo (optional)', file), h('button', { type: 'button', onclick: guard(async () => { found.push({ check, what, area: area.value, serious: serious.checked, photo: file.files[0] ? await shrink(file.files[0]) : '' }); item.remove(); draw() }) }, 'Add defect')); list.after(item); return true }
  const checks = d.checks.map((c) => h('div', { class: 'row between check' }, h('span', {}, c), h('span', { class: 'row' }, ['✓', '✗'].map((mark, i) => h('button', { type: 'button', 'aria-label': `${c} ${i ? 'not right' : 'fine'}`, onclick: (e) => { answers[c] = !i; e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('primary', b === e.target)); if (i) note(c) } }, mark)))))
  return sheet(`Walkaround ${v.reg}`, checks, h('button', { type: 'button', onclick: () => note(null) }, 'Add other damage'), list, form([field('Mileage', input('miles', { type: 'number', required: true, value: v.last?.miles ?? '' })), field('Fuel, eighths of a tank', input('fuel', { type: 'number', min: 0, max: 8, required: true, value: v.last?.fuel ?? 8 }))], 'Sign the walkaround', async (x) => { const r = await send('/walks', 'POST', { van: v.id, miles: x.miles, fuel: x.fuel, answers, defects: found }); toast(r.queued ? 'Saved; will send when online' : r.drive ? 'Clear to drive' : 'Do not drive: tell the manager'); state.van = null; await state.show() }))
}

const tabs = {
  yard: { label: 'Yard', icon: '🚐', async render(state) {
    const d = await api('/yard')
    const chosen = d.vans.find((v) => v.id === state.van)
    if (chosen) return [walkForm(chosen, d, state), h('button', { class: 'ghost', onclick: () => { state.van = null; state.show() } }, 'Back to the yard')]
    return [road(), ...d.vans.map((v) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${v.reg}${v.name ? ` · ${v.name}` : ''}`), badge(v.off ? 'do not drive' : v.stage, tone[v.stage])), h('p', { class: 'muted' }, v.last ? `${v.last.miles} miles · fuel ${v.last.fuel}/8 · ${v.last.who}, ${v.last.date}` : 'Never checked'), v.open.map((x) => defect(x)), h('button', { class: 'primary', onclick: () => { state.van = v.id; state.show() } }, 'Start walkaround'))), !d.vans.length && sheet('', h('p', {}, 'The manager adds vehicles on the Fleet tab.'))]
  } },
  log: { label: 'Log', icon: '📋', async render() {
    const d = await api('/yard')
    return [sheet('Walkarounds', d.walks.map((w) => h('p', {}, `${w.date} · ${w.reg} · ${w.miles} mi · ${w.state === 'held' ? 'held' : 'clear'} · ${w.who}`)), !d.walks.length && h('p', {}, 'None yet.')), h('button', { onclick: guard(async () => downloadCsv('defects.csv', (await api('/export')).rows)) }, 'Download defect record')]
  } },
  fleet: { label: 'Fleet', icon: '🔧', async render(state) {
    const d = await api('/yard')
    if (state.me.role !== 'owner') return [sheet('', h('p', {}, 'The manager closes defects and manages vehicles.'))]
    const fix = (x) => h('button', { onclick: () => { const what = prompt('What was done?'); if (what) guard(async () => { await api(`/defects/${x.id}/fix`, 'POST', { fix: what }); await state.show() })() } }, 'Mark fixed')
    return [...d.vans.filter((v) => v.open.length).map((v) => sheet(v.reg, v.open.map((x) => defect(x, fix(x))))), sheet('Add a vehicle', form([field('Registration', input('reg', { required: true })), field('Name or round', input('name'))], 'Add', async (v) => { await api('/vans', 'POST', v); await state.show() })), ...d.vans.map((v) => h('div', { class: 'card row between' }, v.reg, h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${v.reg} and its records?`)) { await api(`/vans/${v.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))]
  } },
}

phone({ root: $('#root'), appName: 'Handover Van', tabs }).show()
