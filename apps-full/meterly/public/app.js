import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const dial = (value) => h('span', { class: 'dial' }, value == null ? '—' : String(value).padStart(6, '0').split('').map((d) => h('i', {}, d)))
const rates = (t) => t.tiers.map(([upTo, p]) => `${upTo ? 'first ' + upTo : 'then'} at ${(p / 10000).toFixed(4)}`).join(', ')

function billCard(b, pay) {
  return dialog(`Bill ${b.n} · ${b.place}`, h('div', { class: 'stack' }, h('p', { class: 'muted' }, `${b.holder} · ${b.serial} · ${b.fromDate} to ${b.toDate} · due ${b.due}`),
    table(['What', 'Units', 'Amount'], [tr(['Standing charge', '—', cash(b.standing)]), ...b.lines.map((l) => tr([`At ${(l.price / 10000).toFixed(4)} per ${b.unit}`, l.units, cash(l.amount)]))], ''),
    h('p', {}, `Total ${cash(b.total)} · paid ${cash(b.paid)} · owed ${cash(b.owed)}`), pay, h('button', { onclick: () => print() }, 'Print')))
}

const screens = {
  meters: { label: 'Meters', async render(state) {
    const [rows, tariffs] = await Promise.all([api('/meters'), api('/tariffs')])
    const add = () => { const d = dialog('New meter', form([field('Serial', input('serial', { required: true })), field('Where', input('place', { required: true })), field('Account holder', input('holder', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Tariff', select('tariffId', tariffs.map((t) => [t.id, t.name]), tariffs[0]?.id)), field('Digits on the dial', input('digits', { type: 'number', value: 6 }))], 'Add', async (v) => { await api('/meters', 'POST', { ...v, digits: Number(v.digits) }); d.close(); await state.show() })) }
    const read = (m) => { const d = dialog(`${m.place} · ${m.serial}`, h('div', { class: 'stack' }, h('p', {}, 'Last: ', dial(m.lastValue), ` ${m.lastDate ?? ''}`), form([field('Reading now', input('value', { type: 'number', required: true, min: 0 })), field('Date', input('date', { type: 'date', value: new Date().toLocaleDateString('en-CA') }))], 'Record', async (v) => { const r = await api(`/meters/${m.id}/readings`, 'POST', { value: Number(v.value), date: v.date }); d.close(); toast(r.state === 'check' ? `Held: ${r.note}` : `${r.used} ${m.unit} used`); await state.show() }), h('a', { href: '/?meter=' + m.token, target: '_blank' }, 'Account holder’s page'))) }
    return [head('Meters', state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New meter')), table(['Where', 'Holder', 'Supply', 'Reading', 'Read on', 'Owed'], rows.map((m) => tr([m.place, m.holder, m.tariff, dial(m.lastValue), m.lastDate ?? 'never', m.owed ? badge(cash(m.owed), 'warn') : '—'], () => read(m))), 'Register your first meter.')]
  } },
  checks: { label: 'To check', async render(state) {
    const rows = await api('/checks')
    const answer = (r, ok) => h('button', { onclick: guard(async () => { await api(`/readings/${r.id}/check`, 'POST', { ok }); await state.show() }) }, ok ? 'It is right' : 'Reject')
    return [head('Readings to check'), table(['Meter', 'Date', 'Reading', 'Used', 'Why', 'By', ''], rows.map((r) => tr([`${r.place} · ${r.serial}`, r.date, dial(r.value), r.used, badge(r.note, 'warn'), r.who, state.me.role === 'owner' && h('div', { class: 'row' }, answer(r, true), answer(r, false))])), 'Nothing looks unusual.')]
  } },
  bills: { label: 'Bills', async render(state) {
    const rows = await api('/bills')
    const boss = state.me.role === 'owner'
    const open = (b) => { const d = billCard(b, boss && b.owed > 0 && form([field('Payment received', input('amount', { type: 'number', step: '0.01', value: b.owed / 100 }))], 'Record payment', async (v) => { await api(`/bills/${b.n}/payments`, 'POST', { amount: toCents(v.amount) }); d.close(); await state.show() })) }
    return [head('Bills', boss && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/bills', 'POST', {}); toast(`${r.count} bills, ${cash(r.total)}${r.held ? `; ${r.held} held for checking` : ''}`); await state.show() }) }, 'Raise bills')),
      h('div', { class: 'stats' }, stat('Owed', cash(rows.reduce((n, b) => n + b.owed, 0))), stat('Overdue', cash(rows.filter((b) => b.late).reduce((n, b) => n + b.owed, 0)))),
      table(['#', 'Where', 'Period', 'Used', 'Total', 'State'], rows.map((b) => tr([b.n, b.place, `${b.fromDate} – ${b.toDate}`, `${b.used} ${b.unit}`, cash(b.total), badge(b.owed ? (b.late ? 'overdue' : 'due ' + b.due) : 'paid', b.owed ? (b.late ? 'bad' : 'warn') : 'good')], () => open(b))), 'No bills yet.')]
  } },
  tariffs: { label: 'Tariffs', async render(state) {
    const rows = await api('/tariffs')
    return [head('Tariffs'), table(['Supply', 'Unit', 'Standing', 'Price per unit'], rows.map((t) => tr([t.name, t.unit, cash(t.standing), rates(t)])), ''), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Unit', input('unit', { required: true })), field('Standing charge', input('standing', { type: 'number', step: '0.01', required: true }))), field('Bands, one per line as limit:price. Leave the last limit empty.', h('textarea', { name: 'tiers', rows: 3, required: true }, '100:0.15\n:0.22'))], 'Add tariff', async (v) => { await api('/tariffs', 'POST', { name: v.name, unit: v.unit, standing: toCents(v.standing), tiers: v.tiers.split('\n').filter(Boolean).map((l) => { const [a, b] = l.split(':'); return [a.trim() ? Number(a) : null, Math.round(Number(b) * 10000)] }) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Operator'), form([field('Name', input('operator', { value: state.data.operator, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 })), field('Days to pay', input('terms', { type: 'number', value: state.data.terms }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function holder(token) {
  const m = await api('/public/meter/' + token)
  currency = m.currency
  const max = Math.max(1, ...m.readings.map((r) => r.used))
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, m.operator), h('h1', {}, m.place), h('p', {}, `${m.holder} · meter ${m.serial}`), dial(m.readings[0]?.value),
    h('div', { class: 'card' }, form([field('Send us today’s reading', input('value', { type: 'number', required: true, min: 0 }))], 'Send', async (v) => { await api('/public/meter/' + token, 'POST', { value: Number(v.value) }); toast('Thank you'); await holder(token) })),
    h('div', { class: 'usage' }, [...m.readings].reverse().map((r) => h('i', { style: `height:${r.used / max * 100}%`, title: `${r.date}: ${r.used} ${m.unit}` }))),
    h('h2', {}, 'Bills'), table(['#', 'Period', 'Total', 'Owed'], m.bills.map((b) => tr([b.n, `${b.fromDate} – ${b.toDate}`, cash(b.total), cash(b.owed)], () => billCard(b))), 'No bills yet.')))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Meterly', nav: 'side', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.operator, ...s } } })
guard(() => (q.has('meter') ? holder(q.get('meter')) : show()))()
