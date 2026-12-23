import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const today = () => new Date().toLocaleDateString('en-CA')
const tone = { let: 'good', ending: 'warn', 'let soon': 'warn', vacant: 'bad' }

const statement = (a) => table(['Due', 'What', 'Amount', 'Paid'], a.charges.map((c) => tr([c.due, c.label, cash(c.amount), c.paid === c.amount ? badge('paid', 'good') : badge(cash(c.paid), c.due < today() ? 'bad' : '')])), 'Nothing charged yet.')

async function openLease(state, lid) {
  const l = await api('/leases/' + lid)
  const again = async () => { d.close(); await state.show(); await openLease(state, lid) }
  const boss = state.me.role === 'owner'
  const d = dialog(`${l.tenant} · ${l.unit}`, h('div', { class: 'stack' },
    h('p', { class: 'muted' }, `${l.email} · ${l.first} to ${l.ended ?? l.last} · rent ${cash(l.rent)} on day ${l.due_day} · deposit ${cash(l.deposit)}`),
    h('div', { class: 'row' }, badge(`owing ${cash(l.owing)}`, l.arrears ? 'bad' : ''), l.arrears > 0 && badge(`${l.daysLate} days late`, 'bad'), l.credit > 0 && badge(`credit ${cash(l.credit)}`, 'good'), h('a', { href: '/?tenant=' + l.token, target: '_blank' }, 'Tenant page')),
    statement(l),
    form([h('div', { class: 'row' }, field('Payment received', input('amount', { type: 'number', step: '0.01', required: true })), field('Date', input('date', { type: 'date', value: today() })), field('How', input('method', { value: 'Bank transfer' })))], 'Record payment', async (v) => { await api(`/leases/${lid}/payments`, 'POST', { ...v, amount: toCents(v.amount) }); await again() }),
    boss && !l.ended && h('button', { class: 'ghost', onclick: guard(async () => { const date = prompt('Last day of the tenancy (YYYY-MM-DD)', today()); if (!date) return; await api(`/leases/${lid}/end`, 'POST', { date }); await again() }) }, 'End tenancy early')))
}

function letUnit(state, u) {
  const d = dialog(`Let ${u.name}, ${u.property}`, form([field('Tenant', input('tenant', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone')), h('div', { class: 'row' }, field('From', input('first', { type: 'date', required: true, value: today() })), field('To', input('last', { type: 'date', required: true }))), field(`Monthly rent (${currency})`, input('rent', { type: 'number', step: '0.01', required: true, value: u.rent / 100 })), field('Deposit', input('deposit', { type: 'number', step: '0.01', value: u.rent / 100 })), field('Rent due on day', input('dueDay', { type: 'number', min: 1, max: 28, value: 1 }))], 'Start lease', async (v) => { await api('/leases', 'POST', { ...v, unitId: u.id, rent: toCents(v.rent), deposit: toCents(v.deposit), dueDay: Number(v.dueDay) }); d.close(); await state.show() }))
}

const screens = {
  units: { label: 'Units', async render(state) {
    const units = await api('/units')
    const boss = state.me.role === 'owner'
    const add = () => { const d = dialog('New unit', form([field('Property', input('property', { required: true })), field('Unit', input('name', { required: true })), field(`Usual rent (${currency})`, input('rent', { type: 'number', step: '0.01', required: true }))], 'Add', async (v) => { await api('/units', 'POST', { ...v, rent: toCents(v.rent) }); d.close(); await state.show() })) }
    const groups = Object.entries(Object.groupBy(units, (u) => u.property))
    return [head('Units', boss && h('button', { class: 'primary', onclick: add }, 'New unit')),
      groups.length ? groups.map(([name, list]) => h('section', { class: 'stack' }, h('h2', {}, name), h('div', { class: 'block' }, list.map((u) => h('button', { class: 'door ' + u.status.replace(' ', '-'), disabled: !u.leaseId && !boss, onclick: guard(() => (u.leaseId ? openLease(state, u.leaseId) : letUnit(state, u))) }, h('b', {}, u.name), h('span', {}, u.tenant ?? 'Empty'), h('small', {}, cash(u.rent)), badge(u.status, tone[u.status]), u.arrears > 0 && badge(`${cash(u.arrears)} late`, 'bad')))))) : h('p', { class: 'muted' }, 'Add your first unit.')]
  } },
  money: { label: 'Rent', owner: true, async render(state) {
    const r = await api('/report')
    return [head('Rent', h('button', { onclick: guard(async () => { const x = await api('/chase', 'POST', {}); toast(`${x.sent} reminders written`) }) }, 'Remind late payers'), h('button', { class: 'primary', onclick: guard(async () => { const x = await api('/rent', 'POST', { month: today().slice(0, 7) }); toast(x.raised ? `${x.raised} charges raised` : 'Already raised'); await state.show() }) }, 'Raise this month')),
      h('div', { class: 'stats' }, stat('Occupied', r.occupancy + '%'), stat('Monthly rent', cash(r.rentRoll)), stat('Arrears', cash(r.arrears)), stat('Repair spend', cash(r.repairCost))),
      h('h2', {}, 'Behind'), table(['Tenant', 'Owing', 'Days late'], r.behind.map((b) => tr([b.name, cash(b.value), b.days], guard(() => openLease(state, b.leaseId)))), 'Everyone is up to date.'),
      bars('Open repairs', r.repairs)]
  } },
  repairs: { label: 'Repairs', async render(state) {
    const [rows, units] = await Promise.all([api('/repairs'), api('/units')])
    const add = () => { const d = dialog('New repair', form([field('Unit', select('unitId', units.map((u) => [u.id, `${u.name}, ${u.property}`]), units[0]?.id)), field('What is wrong', input('title', { required: true })), field('Detail', h('textarea', { name: 'detail', rows: 3 })), field('How urgent', select('urgency', [['routine', 'Routine'], ['urgent', 'Urgent']], 'routine'))], 'Log repair', async (v) => { await api('/repairs', 'POST', v); d.close(); await state.show() })) }
    const edit = (r) => { const d = dialog(r.title, h('div', { class: 'stack' }, h('p', {}, `${r.unit}, ${r.property} · reported ${when(r.opened)}`), !!r.detail && h('p', {}, r.detail), form([field('Status', select('status', [['reported', 'Reported'], ['booked', 'Booked'], ['done', 'Done']], r.status)), field('Contractor', input('contractor', { value: r.contractor })), field(`Cost (${currency})`, input('cost', { type: 'number', step: '0.01', value: r.cost / 100 }))], 'Save', async (v) => { await api('/repairs/' + r.number, 'PATCH', { ...v, cost: toCents(v.cost) }); d.close(); await state.show() }))) }
    return [head('Repairs', h('button', { class: 'primary', onclick: add }, 'New repair')), table(['#', 'Problem', 'Where', 'Urgency', 'Status', 'Contractor'], rows.map((r) => tr([r.number, r.title, `${r.unit}, ${r.property}`, badge(r.urgency, r.urgency === 'urgent' ? 'bad' : ''), badge(r.status, r.status === 'done' ? 'good' : 'warn'), r.contractor || '—'], () => edit(r))), 'No repairs.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function tenantPage(token) {
  const t = await api('/public/tenant/' + token)
  currency = t.currency
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, t.company), h('h1', {}, t.place), h('p', {}, `${t.tenant} · tenancy to ${t.ends}`),
    h('div', { class: 'stats' }, stat('To pay', cash(t.owing)), stat('Overdue', cash(t.arrears))), statement(t),
    h('div', { class: 'card stack' }, h('h2', {}, 'Report a problem'), form([field('What is wrong', input('title', { required: true })), field('Detail', h('textarea', { name: 'detail', rows: 3 })), field('How urgent', select('urgency', [['routine', 'Can wait a few days'], ['urgent', 'Urgent']], 'routine'))], 'Send', async (v) => { await api(`/public/tenant/${token}/repairs`, 'POST', v); toast('Sent'); await tenantPage(token) })),
    table(['Problem', 'Reported', 'Status'], t.repairs.map((r) => tr([r.title, when(r.opened), badge(r.status, r.status === 'done' ? 'good' : 'warn')])), 'No problems reported.')))
}

const token = new URLSearchParams(location.search).get('tenant')
const { show } = shell({ root, appName: 'Leasehold', nav: 'side', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.company, ...s } } })
guard(() => (token ? tenantPage(token) : show()))()
