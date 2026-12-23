import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge, stat, money, toCents, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { worked: 'warn', pending: '', paid: 'good' }

const tabs = {
  shifts: { label: 'Shifts', icon: '🧾', async render(state) {
    const d = await api('/overview')
    const move = (s, to) => guard(async () => { await send(`/shifts/${s.id}/${to}`, 'POST', {}); await state.show() })
    const log = d.payers.length ? sheet('Log a shift', form([field('Who for', select('payer', d.payers.map((p) => [p.id, p.name]), d.payers[0].id)), field('Date', input('date', { type: 'date', value: d.today })), field('Hours', input('hours', { type: 'number', step: '0.25', required: true })), field('Pay (empty for your hourly rate)', input('pay', { type: 'number', step: '0.01' })), h('div', { class: 'row' }, field('Tips', input('tips', { type: 'number', step: '0.01', value: 0 })), field('Costs', input('costs', { type: 'number', step: '0.01', value: 0 })))], 'Log it', async (v) => { await send('/shifts', 'POST', { payer: v.payer, date: v.date, minutes: Math.round(Number(v.hours) * 60), pay: v.pay === '' ? null : toCents(v.pay), tips: toCents(v.tips), costs: toCents(v.costs) }); await state.show() })) : sheet('', h('p', {}, 'Add who pays you on the Payers tab first.'))
    return [h('div', { class: 'owed' }, h('span', {}, 'Owed to you'), h('strong', {}, money(d.owed, d.currency))), log, ...d.shifts.map((s) => sheet('', h('div', { class: 'row between' }, h('strong', {}, s.payer_name), badge(s.late ? 'late' : s.state, s.late ? 'bad' : tone[s.state])), h('p', { class: 'muted' }, `${s.date} · ${s.minutes / 60} h · ${money(s.pay, d.currency)}${s.tips ? ` + ${money(s.tips, d.currency)} tips` : ''}`), h('div', { class: 'row' }, s.state === 'worked' && h('button', { onclick: move(s, 'pending') }, 'Invoiced'), s.state !== 'paid' && h('button', { class: 'primary', onclick: move(s, 'paid') }, 'Paid'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this shift?')) { await api(`/shifts/${s.id}`, 'DELETE'); await state.show() } }) }, 'Delete'))))]
  } },
  totals: { label: 'Totals', icon: '📊', async render() {
    const d = await api('/overview')
    const block = (name, x) => sheet(name, h('div', { class: 'stats' }, stat('After costs', money(x.net, d.currency)), stat('Hours', Math.round(x.minutes / 6) / 10), stat('Real hourly', money(x.hourly, d.currency))))
    return [block('This month', d.month), block('This year', d.year), sheet('', h('p', {}, `Set aside about ${money(d.setAside, d.currency)} for tax at ${d.taxPercent}%.`), h('p', { class: 'muted' }, 'A rough guide, not tax advice.')), h('button', { onclick: guard(async () => downloadCsv('shifts.csv', (await api('/export')).rows)) }, 'Download spreadsheet')]
  } },
  payers: { label: 'Payers', icon: '🤝', async render(state) {
    const d = await api('/overview')
    return [...d.payers.map((p) => sheet(p.name, h('p', {}, `${money(p.rate, d.currency)} an hour · pays within ${p.days} days`), h('p', { class: p.late ? 'error' : 'muted' }, `Owes ${money(p.owed, d.currency)}${p.late ? ', some late' : ''} · real hourly ${money(p.hourly, d.currency)}`))), sheet('Add a payer', form([field('Name', input('name', { required: true })), field('Hourly rate', input('rate', { type: 'number', step: '0.01', required: true })), field('Pays within days', input('days', { type: 'number', value: 14 }))], 'Add', async (v) => { await api('/payers', 'POST', { name: v.name, rate: toCents(v.rate), days: Number(v.days) }); await state.show() })), state.me.role === 'owner' && sheet('Money settings', form([field('Currency code', input('currency', { value: d.currency, maxlength: 3 })), field('Tax to set aside %', input('taxPercent', { type: 'number', value: d.taxPercent }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Gigpay', tabs }).show()
