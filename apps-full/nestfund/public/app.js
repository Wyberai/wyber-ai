import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, downloadCsv, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { upcoming: '', due: 'warn', paid: 'good', disputed: 'bad' }

const screens = {
  home: { label: 'Bills', async render(state) {
    const d = await api('/home')
    const active = d.members.filter((m) => m.active)
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const payBill = (b) => () => { if (!active.length) return toast('Add household members first', 'bad'); const x = dialog('Pay ' + b.name, form([field('Who paid', select('member', active.map((m) => [m.id, m.name]), active[0].id))], `Mark ${cash(b.amount)} paid`, async (v) => { x.close(); await post(`/bills/${b.id}/pay`, v) })) }
    const add = () => { const x = dialog('Add a bill', form([field('Bill', input('name', { required: true })), h('div', { class: 'row' }, field('Amount', input('amount', { type: 'number', step: '0.01', required: true })), field('Due', input('due', { type: 'date', value: d.today })), field('Repeats', select('every', [[0, 'Once'], [1, 'Monthly'], [3, 'Quarterly'], [12, 'Yearly']], 1)))], 'Add', async (v) => { await api('/bills', 'POST', { name: v.name, amount: toCents(v.amount), due: v.due, every: Number(v.every) }); x.close(); await state.show() })) }
    const row = (b) => h('div', { class: 'bill ' + b.stage }, h('div', { class: 'date' }, h('b', {}, b.due.slice(8)), h('small', {}, new Date(b.due + 'T12:00:00').toLocaleString(undefined, { month: 'short' }))), h('div', {}, h('b', {}, b.name), h('br'), h('small', {}, b.paid_on ? `paid by ${d.members.find((m) => m.id === b.paid_by).name}` : b.every ? 'repeats' : 'one off'), b.disputed && h('small', {}, ' · ' + b.disputed)), h('b', {}, cash(b.amount)), badge(b.stage, tone[b.stage]), h('div', { class: 'row' }, !b.paid_on && !b.disputed && h('button', { class: 'primary', onclick: payBill(b) }, 'Paid'), !b.disputed && h('button', { onclick: guard(async () => { const reason = prompt('What is wrong with this bill?'); if (reason) await post(`/bills/${b.id}/dispute`, { reason }) }) }, 'Query'), b.disputed && state.me.role === 'owner' && h('button', { onclick: guard(() => post(`/bills/${b.id}/resolve`)) }, 'Resolved')))
    return [head('Bills', h('button', { onclick: () => downloadCsv('bills.csv', [['bill', 'due', 'amount', 'paid on'], ...d.bills.map((b) => [b.name, b.due, b.amount / 100, b.paid_on ?? ''])]) }, 'CSV'), h('button', { class: 'primary', onclick: add }, 'Add bill')), h('div', { class: 'stack' }, d.bills.map(row), !d.bills.length && h('p', { class: 'muted' }, 'No bills yet.'))]
  } },
  balances: { label: 'Balances', async render(state) {
    const d = await api('/home')
    const name = (i) => d.members.find((m) => m.id === i).name
    const max = Math.max(1, ...d.members.map((m) => Math.abs(m.balance)))
    return [head('Balances'), h('div', { class: 'card stack' }, d.members.map((m) => h('div', { class: 'scale' }, h('span', {}, m.name + (m.active ? '' : ' (moved out)')), h('span', { class: 'beam' }, h('i', { class: m.balance < 0 ? 'neg' : 'pos', style: `width:${Math.abs(m.balance) / max * 50}%` })), h('b', {}, cash(m.balance))))), h('h2', {}, 'To square up'), d.settle.map((s) => h('div', { class: 'card row' }, h('span', {}, `${name(s.from)} pays ${name(s.to)}`), h('b', {}, cash(s.amount)), h('button', { onclick: guard(async () => { if (!confirm('Has this been paid?')) return; await api('/transfers', 'POST', s); await state.show() }) }, 'Done'))), !d.settle.length && h('p', { class: 'muted' }, 'All square.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Household member', input('name', { required: true })), field('Share weight', input('share', { type: 'number', value: 1, min: 0 })))], 'Add', async (v) => { await api('/members', 'POST', { name: v.name, share: Number(v.share) }); await state.show() }))]
  } },
  pots: { label: 'Pots', async render(state) {
    const d = await api('/home')
    const active = d.members.filter((m) => m.active)
    const move = (p, sign) => () => { if (!active.length) return toast('Add household members first', 'bad'); const x = dialog((sign > 0 ? 'Add to ' : 'Take from ') + p.name, form([field('Who', select('member', active.map((m) => [m.id, m.name]), active[0].id)), field('Amount', input('amount', { type: 'number', step: '0.01', required: true, min: 0.01 })), field('Note', input('note'))], 'Save', async (v) => { await api(`/pots/${p.id}/move`, 'POST', { ...v, amount: sign * toCents(v.amount) }); x.close(); await state.show() })) }
    return [head('Pots'), h('div', { class: 'jars' }, d.pots.map((p) => h('div', { class: 'card stack jar' }, h('b', {}, p.name), h('span', { class: 'glass' }, h('i', { style: `height:${Math.min(100, Math.round(p.saved / p.goal * 100))}%` })), h('span', {}, `${cash(p.saved)} of ${cash(p.goal)}`), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: move(p, 1) }, 'Add'), h('button', { onclick: move(p, -1) }, 'Take out')), p.moves.slice(0, 3).map((m) => h('small', {}, `${m.on_date} ${m.member} ${cash(m.amount)} ${m.note}`))))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('New pot', input('name', { required: true })), field('Goal', input('goal', { type: 'number', required: true })))], 'Create', async (v) => { await api('/pots', 'POST', { name: v.name, goal: toCents(v.goal) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Household'), form([field('Name', input('household', { value: state.data.household, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Nestfund', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.household, ...s } } })
guard(() => app.show())()
