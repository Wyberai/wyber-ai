import { $, h, api, field, input, form, swap, dialog } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const coins = () => h('div', { class: 'jar' }, h('i', {}, '🪙'), h('i', {}, '🪙'), h('i', {}, '🪙'), h('span', {}, '🫙'))
const bar = (g, currency) => h('div', {}, h('div', { class: 'row between' }, h('strong', {}, g.name), badge(g.stage, g.stage === 'earned' ? 'good' : g.stage === 'saving' ? 'warn' : '')), h('div', { class: 'meter' }, h('i', { style: `width:${Math.round((g.saved / g.price) * 100)}%` })), h('small', { class: 'muted' }, `${money(g.saved, currency)} of ${money(g.price, currency)}`))
const ask = (title, fields, label, go) => () => { const x = dialog(title, form(fields, label, async (v) => { await go(v); x.close() })) }

async function childPage(token, given) {
  const d = given ?? await api('/public/kid/' + token)
  const post = async (what, body) => childPage(token, await api(`/public/kid/${token}/${what}`, 'POST', body))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.name}’s Kidcoin`)), h('main', { class: 'stack' }, coins(), h('div', { class: 'spare' }, h('span', {}, 'Spare coins'), h('strong', {}, money(d.spare, d.currency))), d.goals.map((g) => sheet('', bar(g, d.currency), g.stage !== 'earned' && h('div', { class: 'row' }, g.saved < g.price && d.spare > 0 && h('button', { class: 'primary', onclick: ask(`Save for ${g.name}`, [field('How much', input('amount', { type: 'number', step: '0.01', required: true }))], 'Save it', (v) => post('save', { goal: g.id, amount: toCents(v.amount) })) }, 'Put in'), g.saved > 0 && h('button', { onclick: guard(() => post('save', { goal: g.id, amount: -g.saved })) }, 'Take back')))), sheet('Jobs', d.jobs.map((j) => h('div', { class: 'row between' }, h('span', {}, `${j.name} · ${money(j.pays, d.currency)}`), j.state === 'open' ? h('button', { class: 'primary', onclick: guard(() => post('job', { job: j.id })) }, 'Done') : h('span', { class: 'muted' }, 'waiting'))), !d.jobs.length && h('p', { class: 'muted' }, 'No jobs today.')), sheet('New dream', form([field('I am saving for', input('name', { required: true })), field('It costs', input('price', { type: 'number', step: '0.01', required: true }))], 'Add', (v) => post('goal', { name: v.name, price: toCents(v.price) }))))))
}

const tabs = {
  family: { label: 'Family', icon: '🫙', async render(state) {
    const d = await api('/family')
    const post = (path, body = {}) => async () => { await send(path, 'POST', body); await state.show() }
    return [coins(), ...d.kids.map((k) => sheet(`${k.name} · ${money(k.spare, d.currency)} spare`, k.jobs.filter((j) => j.state === 'done').map((j) => h('div', { class: 'row between' }, h('span', {}, `${j.name} done? ${money(j.pays, d.currency)}`), h('span', { class: 'row' }, h('button', { class: 'primary', onclick: guard(post(`/jobs/${j.id}/approve`)) }, 'Pay'), h('button', { onclick: guard(post(`/jobs/${j.id}/redo`)) }, 'Redo')))), k.goals.map((g) => h('div', {}, bar(g, d.currency), g.stage !== 'earned' && g.saved >= g.price && h('button', { class: 'primary', onclick: guard(post(`/goals/${g.id}/bought`)) }, 'Bought it'))), h('div', { class: 'row' }, h('button', { onclick: ask(`A job for ${k.name}`, [field('Job', input('name', { required: true })), field('Pays', input('pays', { type: 'number', step: '0.01', required: true }))], 'Add job', (v) => post(`/kids/${k.id}/jobs`, { name: v.name, pays: toCents(v.pays) })()) }, 'Add job'), h('button', { onclick: ask('Gift or spend', [field('What for', input('what', { required: true })), field('Amount (minus to spend)', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record', (v) => post(`/kids/${k.id}/money`, { what: v.what, amount: toCents(v.amount) })()) }, 'Money in or out')), h('a', { href: `/?kid=${k.token}`, target: '_blank' }, `${k.name}’s own link`), h('details', {}, h('summary', {}, 'History'), k.ledger.map((l) => h('p', { class: 'muted' }, `${l.date} ${l.what} ${money(l.amount, d.currency)}`))))), !d.kids.length && sheet('', h('p', {}, 'Add a child below.')), state.me.role === 'owner' && sheet('Add a child', form([field('Name', input('name', { required: true })), field('Pocket money a week', input('weekly', { type: 'number', step: '0.01', value: 0 }))], 'Add', async (v) => { await api('/kids', 'POST', { name: v.name, weekly: toCents(v.weekly) }); await state.show() })), sheet('', h('p', { class: 'muted' }, 'A tally only. No real money moves through this app.'))]
  } },
}

const token = new URLSearchParams(location.search).get('kid')
if (token) guard(() => childPage(token))()
else phone({ root, appName: 'Kidcoin', tabs }).show()
