import { $, h, api, dialog, field, input, form, swap } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const root = $('#root')
const tone = { due: 'warn', missed: 'bad', taken: 'good' }

async function watchPage(token) {
  const d = await api('/public/watch/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Pillwise')), h('main', { class: 'stack' }, sheet(`${d.name}, today`, d.doses.map((x) => h('div', { class: 'row between' }, h('span', {}, x.time), badge(x.state, tone[x.state]))), !d.doses.length && h('p', {}, 'Nothing listed today.')))))
}

const tabs = {
  today: { label: 'Today', icon: '💊', async render(state) {
    const d = await api('/overview')
    const take = (x, undo) => guard(async () => { await send(`/meds/${x.med}/take`, 'POST', { time: x.time, undo }); await state.show() })
    return [h('div', { class: 'capsule' }, h('i'), h('b')), ring(d.doses.filter((x) => x.state === 'taken').length, d.doses.length, 'taken today'), ...d.doses.map((x) => sheet('', h('div', { class: 'row between' }, h('h2', {}, `${x.time} ${x.name}`), badge(x.state, tone[x.state])), h('p', { class: 'muted' }, [x.dose, x.note].filter(Boolean).join(' · ')), x.state === 'taken' ? h('button', { class: 'ghost', onclick: take(x, true) }, 'Undo') : h('button', { class: 'primary', onclick: take(x) }, 'I took it'), x.state === 'missed' && h('p', { class: 'muted' }, 'Check the leaflet or ask a pharmacist before taking a late dose.'))), !d.doses.length && sheet('', h('p', {}, 'Add a medicine to see today’s doses.'))]
  } },
  meds: { label: 'Medicines', icon: '🧴', async render(state) {
    const d = await api('/overview')
    const refill = (m) => () => { const x = dialog(`Refill ${m.name}`, form([field('How many added', input('count', { type: 'number', value: 28, min: 1 }))], 'Add', async (v) => { await api(`/meds/${m.id}/refill`, 'POST', { count: Number(v.count) }); x.close(); await state.show() })) }
    return [...d.meds.map((m) => sheet(m.name, h('p', {}, `${m.dose} at ${m.times.join(', ')}`), h('p', { class: m.low ? 'error' : 'muted' }, `${m.left} left${m.days === null ? '' : `, about ${m.days} days`}`), h('div', { class: 'row' }, h('button', { onclick: refill(m) }, 'Refill'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Stop listing ${m.name}?`)) { await api(`/meds/${m.id}`, 'DELETE'); await state.show() } }) }, 'Stop')))), sheet('Add a medicine', form([field('Name', input('name', { required: true })), field('Dose as on the label', input('dose', { required: true })), field('Times, separated by commas', input('times', { value: '08:00', required: true })), field('How many each time', input('per', { type: 'number', value: 1, min: 1 })), field('How many you have', input('left', { type: 'number', value: 28, min: 0 })), field('Note', input('note'))], 'Add', async (v) => { await api('/meds', 'POST', { ...v, times: v.times.split(',').map((t) => t.trim()).filter(Boolean), per: Number(v.per), left: Number(v.left) }); await state.show() }))]
  } },
  week: { label: 'Week', icon: '📅', async render(state) {
    const d = await api('/overview')
    const toggle = guard(async () => { await api('/watch', 'POST', { on: !d.watch }); await state.show() })
    return [bars('Doses taken', d.week.map((w) => ({ name: `${w.date.slice(5)} (${w.taken} of ${w.due})`, value: w.due ? Math.round((w.taken / w.due) * 100) : 0 })), (v) => `${v}%`), sheet('Someone you trust', h('p', { class: 'muted' }, 'A private link shows them only the times and whether each was taken. No medicine names.'), d.watch && h('input', { value: `${location.origin}/?watch=${d.watch}`, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Link' }), h('button', { class: d.watch ? '' : 'primary', onclick: toggle }, d.watch ? 'Stop sharing' : 'Make a link'))]
  } },
}

const token = new URLSearchParams(location.search).get('watch')
if (token) guard(() => watchPage(token))()
else phone({ root, appName: 'Pillwise', tabs }).show()
