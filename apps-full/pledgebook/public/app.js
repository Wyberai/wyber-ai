import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { received: 'good', active: 'good', overdue: 'bad', awaiting: 'warn', 'part paid': 'warn', stopped: '' }
const jar = (received, goal) => h('div', { class: 'jar', role: 'img', 'aria-label': `${cash(received)} of ${cash(goal)}` }, h('i', { style: `height:${Math.min(100, received / goal * 100)}%` }), h('span', {}, Math.round(received / goal * 100) + '%'))

const screens = {
  campaigns: { label: 'Campaigns', async render(state) {
    const rows = await api('/campaigns')
    const boss = state.me.role === 'owner'
    const add = () => { const d = dialog('New campaign', form([field('Title', input('title', { required: true })), field('Web address word', input('slug', { required: true, pattern: '[a-z0-9\\-]+' })), field(`Goal (${currency})`, input('goal', { type: 'number', step: '0.01', required: true })), field('Story', h('textarea', { name: 'story', rows: 5, required: true }))], 'Create', async (v) => { await api('/campaigns', 'POST', { ...v, goal: toCents(v.goal) }); d.close(); await state.show() })) }
    return [head('Campaigns', boss && h('button', { class: 'primary', onclick: add }, 'New campaign')), h('div', { class: 'jars' }, rows.map((c) => h('article', { class: 'card stack' }, h('h2', {}, c.title), jar(c.received, c.goal), h('p', {}, `${cash(c.received)} received of ${cash(c.goal)}`), h('p', { class: 'muted' }, `${c.donors} donors · ${cash(c.monthly)} a month promised`), h('div', { class: 'row' }, h('a', { href: '/?give=' + c.slug, target: '_blank' }, 'Public page'), boss && h('button', { onclick: guard(async () => { await api('/campaigns/' + c.id, 'PATCH', { open: !c.open }); await state.show() }) }, c.open ? 'Close' : 'Reopen')))))]
  } },
  pledges: { label: 'Pledges', async render(state) {
    const [rows, camps] = await Promise.all([api('/pledges'), api('/campaigns')])
    const add = () => { const d = dialog('Record a pledge', form([field('Campaign', select('campaignId', camps.filter((c) => c.open).map((c) => [c.id, c.title]), camps[0]?.id)), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Amount', input('amount', { type: 'number', step: '0.01', required: true })), field('How often', select('monthly', [['false', 'Once'], ['true', 'Every month']], 'false'))], 'Save', async (v) => { await api('/pledges', 'POST', { ...v, amount: toCents(v.amount) }); d.close(); await state.show() })) }
    const open = (p) => { const d = dialog(`${p.name} · ${p.campaign}`, h('div', { class: 'stack' }, h('p', {}, `${cash(p.amount)}${p.monthly ? ' every month, next ' + p.next_due : ''} · received so far ${cash(p.paid)}`), !!p.message && h('p', {}, `“${p.message}”`), !p.stopped && p.state !== 'received' && form([h('div', { class: 'row' }, field('Amount', input('amount', { type: 'number', step: '0.01', value: (p.monthly ? p.amount : p.amount - p.paid) / 100 })), field('Paid by', select('method', ['bank', 'cash', 'card', 'cheque'].map((m) => [m, m]), 'bank')))], 'Record money and issue receipt', async (v) => { const r = await api(`/pledges/${p.id}/gifts`, 'POST', { amount: toCents(v.amount), method: v.method }); d.close(); toast('Receipt ' + r.receipt); await state.show() }), !p.stopped && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm('Stop this pledge?')) return; await api(`/pledges/${p.id}/stop`, 'POST', {}); d.close(); await state.show() }) }, 'Stop pledge'))) }
    return [head('Pledges', h('button', { class: 'primary', onclick: add }, 'Record a pledge')), table(['Date', 'Donor', 'Campaign', 'Amount', 'State'], rows.map((p) => tr([p.created, p.name, p.campaign, cash(p.amount) + (p.monthly ? ' monthly' : ''), badge(p.state, tone[p.state])], () => open(p))), 'No pledges yet.')]
  } },
  receipts: { label: 'Receipts', owner: true, async render(state) {
    const rows = await api('/gifts')
    return [head('Receipts', h('button', { onclick: () => downloadCsv('receipts.csv', [['receipt', 'date', 'donor', 'campaign', 'method', 'amount', 'voided'], ...rows.map((g) => [g.receipt, g.date, g.name, g.campaign, g.method, g.amount / 100, g.voided ?? ''])]) }, 'Export CSV')), h('div', { class: 'stats' }, stat('Received', cash(rows.filter((g) => !g.voided).reduce((n, g) => n + g.amount, 0)))), table(['No', 'Date', 'Donor', 'Campaign', 'Amount', ''], rows.map((g) => tr([h('a', { href: '/?receipt=' + g.token, target: '_blank' }, g.receipt), g.date, g.name, g.campaign, cash(g.amount), g.voided ? badge('void: ' + g.voided, 'bad') : h('button', { class: 'ghost', onclick: guard(async () => { const reason = prompt('Why void this receipt?'); if (!reason) return; await api(`/gifts/${g.receipt}/void`, 'POST', { reason }); await state.show() }) }, 'Void')])), 'No money recorded yet.')]
  } },
  donors: { label: 'Donors', async render() {
    const rows = await api('/donors')
    return [head('Donors'), table(['Name', 'Email', 'Pledges', 'Given', 'Last gift'], rows.map((d) => tr([d.name, d.email, d.pledges, cash(d.given), d.lapsed ? badge('lapsed · ' + d.last, 'warn') : d.last ?? '—'])), 'Donors appear with their first pledge.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Charity'), form([field('Name', input('charity', { value: state.data.charity, required: true })), field('Registration line on receipts', input('registration', { value: state.data.registration })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function give(slug) {
  const c = await api('/public/campaign/' + slug)
  currency = c.currency
  const amount = input('amount', { type: 'number', min: 1, step: '0.01', required: true, value: 25 })
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, c.charity), h('h1', {}, c.title), h('p', {}, c.story), h('div', { class: 'row' }, jar(c.received, c.goal), h('p', {}, `${cash(c.received)} of ${cash(c.goal)} · ${c.donors} supporters`)),
    c.open ? h('div', { class: 'card stack' }, h('div', { class: 'row' }, [10, 25, 50, 100].map((n) => h('button', { type: 'button', onclick: () => { amount.value = n } }, String(n)))), form([field('Amount', amount), field('How often', select('monthly', [['false', 'Once'], ['true', 'Every month']], 'false')), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Message (optional)', input('message', { maxlength: 300 })), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'anonymous' }), 'Keep my name off the page')], 'Make my pledge', async (v) => { await api('/public/pledge', 'POST', { ...v, campaignId: c.id, amount: toCents(v.amount), anonymous: !!v.anonymous && v.anonymous !== 'false' }); toast('Thank you. We will be in touch about payment.'); await give(slug) }), h('small', { class: 'muted' }, 'This records your promise. No card is taken here.')) : badge('this campaign has closed', ''),
    h('ul', { class: 'wall' }, c.wall.map((w) => h('li', {}, h('b', {}, w.name), w.monthly ? ' · monthly' : '', !!w.message && h('p', {}, w.message))))))
}
async function receipt(token) {
  const g = await api('/public/receipt/' + token)
  currency = g.currency
  swap(root, h('div', { class: 'page card stack slip' }, h('p', {}, g.charity), h('small', { class: 'muted' }, g.registration), h('h1', {}, `Receipt ${g.receipt}`), !!g.voided && badge('VOID: ' + g.voided, 'bad'), h('p', {}, `Received from ${g.name} on ${g.date}`), h('p', { class: 'big' }, cash(g.amount)), h('p', {}, `For ${g.campaign}, by ${g.method}.`), h('button', { onclick: () => print() }, 'Print')))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Pledgebook', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.charity, ...s } } })
guard(() => (q.has('give') ? give(q.get('give')) : q.has('receipt') ? receipt(q.get('receipt')) : show()))()
