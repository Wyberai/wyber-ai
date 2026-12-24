import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const barn = () => h('div', { class: 'field' }, h('span', {}, '🐄'), h('span', {}, '🐑'), h('span', {}, '🐖'))
const hold = (a) => [a.hold.meat && badge(`meat until ${a.hold.meat}`, 'bad'), a.hold.milk && badge(`milk until ${a.hold.milk}`, 'warn')]

const tabs = {
  due: { label: 'Due', icon: '💉', async render(state) {
    const d = await api('/barn')
    const dose = (x, label) => form([h('div', { class: 'row' }, field('Amount', input('amount', { value: x.amount, placeholder: '10 ml' })), field('Batch', input('batch', { value: x.batch })))], label, async (v) => { await send(`/doses/${x.id}/give`, 'POST', v); await state.show() })
    const unfinished = d.given.filter((x) => x.stage === 'given')
    return [barn(), ...d.due.filter((x) => x.due <= d.today).map((x) => sheet('', h('div', { class: 'row between' }, h('h2', {}, x.tag), badge(x.late ? 'overdue' : 'due', x.late ? 'bad' : 'warn')), h('p', {}, `${x.medicine_name} · ${x.reason}`), h('p', { class: 'muted' }, `${x.pen} · due ${x.due}`), dose(x, 'Given'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this dose?')) { await api(`/doses/${x.id}`, 'DELETE'); await state.show() } }) }, 'Cancel dose'))), unfinished.length > 0 && h('h2', {}, 'Finish the record'), ...unfinished.map((x) => sheet(`${x.tag} · ${x.medicine_name}`, h('p', { class: 'muted' }, `Given ${x.given}; add amount and batch`), dose(x, 'Add to book'))), !d.due.some((x) => x.due <= d.today) && sheet('', h('p', {}, 'Nothing due today.'))]
  } },
  herd: { label: 'Herd', icon: '🏷', async render(state) {
    const d = await api('/barn')
    return [sheet('Book treatment', d.medicines.length && d.animals.length ? form([field('Medicine', select('medicine', d.medicines.map((m) => [m.id, m.name]), d.medicines[0].id)), field('Reason', input('reason', { required: true })), field('First dose', input('from', { type: 'date', value: d.today })), h('div', { class: 'row' }, field('Doses', input('doses', { type: 'number', value: 1, min: 1 })), field('Days apart', input('every', { type: 'number', value: 1, min: 1 }))), h('div', { class: 'tags' }, d.animals.map((a) => h('label', {}, input('a_' + a.id, { type: 'checkbox' }), a.tag)))], 'Book', async (v) => { await api('/courses', 'POST', { ...v, doses: Number(v.doses), every: Number(v.every), animals: d.animals.filter((a) => v['a_' + a.id]).map((a) => a.id) }); state.view = 'due'; await state.show() }) : h('p', { class: 'muted' }, 'Add animals here and medicines on the Book tab.')), ...d.animals.map((a) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${a.tag} · ${a.kind}`), h('span', { class: 'muted' }, a.pen)), h('div', { class: 'row' }, ...hold(a), state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`${a.tag} has left the farm?`)) { await api(`/animals/${a.id}/gone`, 'POST', {}); await state.show() } }) }, 'Left farm')))), sheet('Add an animal', form([field('Tag', input('tag', { required: true })), field('Kind', input('kind', { required: true, value: state.kind ?? 'Cow' })), field('Pen', input('pen', { value: state.pen ?? '' }))], 'Add', async (v) => { state.kind = v.kind; state.pen = v.pen; await api('/animals', 'POST', v); await state.show() }))]
  } },
  book: { label: 'Book', icon: '📒', async render(state) {
    const d = await api('/barn')
    return [h('button', { onclick: guard(async () => downloadCsv('medicine-book.csv', (await api('/export')).rows)) }, 'Download the medicine book'), ...d.given.map((x) => sheet('', h('strong', {}, `${x.given} · ${x.tag} · ${x.medicine_name}`), h('p', { class: 'muted' }, `${x.amount || 'no amount'} · batch ${x.batch || '?'} · ${x.who} · meat clear ${x.meat_clear}`))), state.me.role === 'owner' && sheet('Medicines and withdrawal', d.medicines.map((m) => h('p', { class: 'muted' }, `${m.name}: meat ${m.meat_days} d, milk ${m.milk_days} d`)), form([field('Medicine', input('name', { required: true })), h('div', { class: 'row' }, field('Meat days', input('meat_days', { type: 'number', value: 0, min: 0 })), field('Milk days', input('milk_days', { type: 'number', value: 0, min: 0 })))], 'Save medicine', async (v) => { await api('/medicines', 'POST', { name: v.name, meat_days: Number(v.meat_days), milk_days: Number(v.milk_days) }); await state.show() }), h('p', { class: 'muted' }, 'Take withdrawal days from the product label or your vet.'))]
  } },
}

phone({ root: $('#root'), appName: 'Dosebarn', tabs }).show()
