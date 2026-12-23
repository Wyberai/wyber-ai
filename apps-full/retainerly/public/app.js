import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const hrs = (m) => (m / 60).toFixed(1) + 'h'
const today = () => new Date().toLocaleDateString('en-CA')
const tone = { 'on track': 'good', over: 'bad', 'burning fast': 'warn', 'under used': 'warn', paused: '' }
const ring = (percent) => h('div', { class: 'ring' + (percent > 100 ? ' over' : ''), style: `--p:${Math.min(100, percent)}` }, h('b', {}, percent + '%'))
const workTable = (rows, remove) => table(['Date', 'Work', 'Time', ...(remove ? ['By', ''] : [])], rows.map((l) => tr([l.date, l.task, hrs(l.minutes), ...(remove ? [l.name, h('button', { class: 'ghost', onclick: remove(l) }, 'Delete')] : [])])), 'No work logged.')

function logTime(state, rows, preset) {
  const d = dialog('Log time', form([field('Client', select('retainerId', rows.filter((r) => !r.paused).map((r) => [r.id, r.client]), preset)), field('Minutes', input('minutes', { type: 'number', min: 1, required: true })), field('What you did', input('task', { required: true })), field('Date', input('date', { type: 'date', value: today(), max: today() }))], 'Log it', async (v) => { await api('/logs', 'POST', { ...v, minutes: Number(v.minutes) }); d.close(); await state.show(); toast('Logged') }))
}
function edit(state, r) {
  const d = dialog(r ? r.client : 'New retainer', form([field('Client', input('client', { required: true, value: r?.client })), field(`Monthly fee (${currency})`, input('fee', { type: 'number', step: '0.01', required: true, value: r ? r.fee / 100 : '' })), field('Hours each month', input('hours', { type: 'number', required: true, value: r?.hours })), field(`Extra hours cost (${currency})`, input('overRate', { type: 'number', step: '0.01', required: true, value: r ? r.over_rate / 100 : '' })), field('Unused hours that carry over, up to %', input('rollover', { type: 'number', min: 0, max: 100, value: r?.rollover ?? 25 })), field('Lead', select('leadId', [['', 'No one'], ...state.data.people.map((p) => [p.id, p.name])], r?.lead_id ?? '')), r ? field('Paused', select('paused', [['false', 'No'], ['true', 'Yes']], String(!!r.paused))) : field('Starts', input('start', { type: 'date', value: today() }))], 'Save', async (v) => { await api('/retainers' + (r ? '/' + r.id : ''), r ? 'PATCH' : 'POST', { ...v, fee: toCents(v.fee), overRate: toCents(v.overRate), hours: Number(v.hours), rollover: Number(v.rollover) }); d.close(); await state.show() }))
}
async function open(state, id, rows) {
  const r = await api('/retainers/' + id)
  const d = dialog(r.client, h('div', { class: 'stack' },
    h('p', { class: 'muted' }, `${cash(r.fee)} for ${r.hours}h · extra ${cash(r.over_rate)}/h · ${r.rollover}% carry-over · lead ${r.lead ?? 'none'}`),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { d.close(); logTime(state, rows, id) } }, 'Log time'), state.me.role === 'owner' && h('button', { onclick: () => { d.close(); edit(state, r) } }, 'Edit'), h('a', { href: '/?usage=' + r.token, target: '_blank' }, 'Client page')),
    table(['Month', 'Allowance', 'Carried in', 'Used', 'Over'], r.history.map((p) => tr([p.month, hrs(p.allowance), hrs(p.carried), hrs(p.spent), p.over ? `${hrs(p.over)} · ${cash(p.overCharge)}` : '—'])), ''),
    workTable(r.logs, (l) => guard(async () => { await api('/logs/' + l.id, 'DELETE'); d.close(); await state.show() }))))
}

const screens = {
  board: { label: 'Retainers', async render(state) {
    const rows = await api('/retainers')
    return [head('This month', state.me.role === 'owner' && h('button', { onclick: () => edit(state) }, 'New retainer'), h('button', { class: 'primary', onclick: () => logTime(state, rows) }, 'Log time')),
      rows.length ? h('div', { class: 'gauges' }, rows.map((r) => h('button', { class: 'gauge', onclick: guard(() => open(state, r.id, rows)) }, ring(r.percent), h('b', {}, r.client), h('span', { class: 'muted' }, `${hrs(r.left)} left of ${hrs(r.allowance)}`), badge(r.health, tone[r.health])))) : h('p', { class: 'muted' }, 'Add your first retainer.')]
  } },
  billing: { label: 'Billing', owner: true, async render(state) {
    const r = await api('/report')
    const d = new Date(); d.setDate(0)
    const month = h('input', { type: 'month', value: d.toLocaleDateString('en-CA').slice(0, 7), style: 'width:auto', 'aria-label': 'Month' })
    return [head('Billing', month, h('button', { class: 'primary', onclick: guard(async () => { const x = await api('/bill', 'POST', { month: month.value }); toast(`${x.count} retainers, ${cash(x.total)}`); await state.show() }) }, 'Bill this month')),
      h('div', { class: 'stats' }, stat('Monthly retainers', cash(r.monthly))), table(['Month', 'Client', 'Fee', 'Extra time', 'Extra charge', 'Total'], r.bills.map((b) => tr([b.month, b.client, cash(b.fee), hrs(b.overMinutes), cash(b.overCharge), cash(b.fee + b.overCharge)])), 'Nothing billed yet.'), bars('Hours by person, last 30 days', r.people)]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Agency'), form([field('Name', input('agency', { value: state.data.agency, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function usage(token) {
  const u = await api('/public/usage/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, u.agency), h('h1', {}, u.client), h('div', { class: 'row' }, ring(u.now.percent), h('p', {}, `${hrs(u.now.spent)} used of ${hrs(u.now.allowance)} this month`)),
    table(['Month', 'Used', 'Allowance'], u.history.map((p) => tr([p.month, hrs(p.spent), hrs(p.allowance)])), ''), workTable(u.work)))
}

const token = new URLSearchParams(location.search).get('usage')
const { show } = shell({ root, appName: 'Retainerly', screens, load: async () => { const [s, people] = await Promise.all([api('/settings'), api('/people')]); currency = s.currency; return { title: s.agency, ...s, people } } })
guard(() => (token ? usage(token) : show()))()
