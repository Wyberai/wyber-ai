import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const tone = { added: 'warn', agreed: '', settled: 'good' }
const coins = () => h('div', { class: 'toss' }, h('span', {}, '🧑'), h('i', {}, '🪙'), h('span', {}, '🧑'))

async function matePage(token, given) {
  const d = given ?? await api('/public/mate/' + token)
  const say = (body) => guard(async () => matePage(token, await api('/public/mate/' + token, 'POST', body)))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.trip)), h('main', { class: 'stack' }, coins(), sheet(`${d.me}, ${d.balance === 0 ? 'you are square' : d.balance > 0 ? 'you are owed ' + money(d.balance, d.currency) : 'you owe ' + money(-d.balance, d.currency)}`, d.transfers.map((t) => h('p', {}, `${t.from} pays ${t.to} ${money(t.cents, d.currency)}`))), d.costs.map((c) => sheet('', h('div', { class: 'row between' }, h('strong', {}, c.what), badge(c.stage, tone[c.stage])), h('p', { class: 'muted' }, `${money(c.cents, d.currency)} paid by ${c.paid_by} · your part ${money(c.part, d.currency)}`), c.query && h('p', { class: 'error' }, c.query), c.part > 0 && c.stage !== 'settled' && h('div', { class: 'row' }, !c.agreed && h('button', { class: 'primary', onclick: say({ cost: c.id }) }, 'Looks right'), h('button', { class: 'ghost', onclick: () => { const x = dialog('Question this', form([field('What is wrong?', input('query', { required: true }))], 'Send', async (v) => { const r = await api('/public/mate/' + token, 'POST', { cost: c.id, query: v.query }); x.close(); await matePage(token, r) })) } }, 'Question it')))))))
}

const tabs = {
  trip: { label: 'Trip', icon: '🧾', async render(state) {
    const d = await api('/trips')
    const t = d.trips.find((x) => x.id === state.trip) ?? d.trips[0]
    if (!t) return [coins(), sheet('', h('p', {}, 'Start a trip on the Trips tab.'))]
    const name = Object.fromEntries(t.mates.map((m) => [m.id, m.name]))
    const add = sheet('Add a cost', form([field('What was it?', input('what', { required: true })), field('Amount', input('amount', { type: 'number', step: '0.01', required: true })), field('Who paid', select('paid_by', t.mates.map((m) => [m.id, m.name]), state.payer ?? t.mates[0].id)), h('span', { class: 'muted' }, 'Shares (0 leaves them out)'), h('div', { class: 'shares' }, t.mates.map((m) => h('label', {}, m.name, input('s_' + m.id, { type: 'number', value: 1, min: 0, max: 100 }))))], 'Add it', async (v) => { state.payer = v.paid_by; await send(`/trips/${t.id}/costs`, 'POST', { what: v.what, cents: toCents(v.amount), paid_by: v.paid_by, shares: Object.fromEntries(t.mates.map((m) => [m.id, Number(v['s_' + m.id])])) }); await state.show() }))
    return [h('h2', {}, `${t.name} · ${money(t.total, t.currency)}`), sheet('To settle up', t.transfers.map((x) => h('div', { class: 'row between' }, h('span', {}, `${name[x.from]} → ${name[x.to]} ${money(x.cents, t.currency)}`), h('button', { class: 'primary', onclick: guard(async () => { await api(`/trips/${t.id}/pay`, 'POST', x); await state.show() }) }, 'Paid'))), !t.transfers.length && h('p', { class: 'muted' }, 'Everyone is square.')), add, ...t.costs.map((c) => sheet('', h('div', { class: 'row between' }, h('strong', {}, c.what), badge(c.stage, tone[c.stage])), h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${money(c.cents, t.currency)} by ${name[c.paid_by]}, for ${Object.keys(c.parts).length}`), c.stage !== 'settled' && h('button', { class: 'ghost', 'aria-label': `Remove ${c.what}`, onclick: guard(async () => { await api(`/costs/${c.id}`, 'DELETE'); await state.show() }) }, '✕')), c.query && h('p', { class: 'error' }, c.query)))]
  } },
  trips: { label: 'Trips', icon: '🚐', async render(state) {
    const d = await api('/trips')
    return [sheet('New trip', form([field('Name', input('name', { required: true })), field('Who is coming, separated by commas', input('mates', { required: true }))], 'Start', async (v) => { const r = await api('/trips', 'POST', { name: v.name, mates: v.mates.split(',') }); state.trip = r.id; state.view = 'trip'; await state.show() })), ...d.trips.map((t) => sheet(t.name, h('button', { onclick: guard(async () => { state.trip = t.id; state.view = 'trip'; await state.show() }) }, 'Open'), t.mates.map((m) => h('div', { class: 'row between' }, h('a', { href: `/?mate=${m.token}`, target: '_blank' }, `${m.name}’s link`), h('span', { class: 'muted' }, money(t.balance[m.id], t.currency))))))]
  } },
}

const token = new URLSearchParams(location.search).get('mate')
if (token) guard(() => matePage(token))()
else phone({ root, appName: 'Splitmate', tabs }).show()
