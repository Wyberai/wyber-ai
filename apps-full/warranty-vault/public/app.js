import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, when, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', find = ''
const cash = (c) => money(c, currency)
const tone = { covered: 'good', ending: 'warn', expired: 'bad', claimed: 'warn', repairing: '', resolved: 'good' }
const today = () => new Date().toLocaleDateString('en-CA')
const left = (p) => (p.daysLeft < 0 ? 'cover ended ' + p.ends : p.daysLeft === 0 ? 'ends today' : `${p.daysLeft} days left`)
const itemFields = (own) => [field('Product', input('name', { required: true })), field('Serial number', input('serial', { required: true })), own && field('Bought from', input('vendor', { required: true })), h('div', { class: 'row' }, field('Bought on', input('bought', { type: 'date', value: today(), max: today() })), field('Months of cover', input('months', { type: 'number', value: 12, min: 1 })), own && field('Price', input('price', { type: 'number', step: '0.01', value: 0 }))), field('Link to the receipt', input('receipt', { type: 'url' })), field(own ? 'Who has it' : 'Your name', input('holder', { required: !own })), field(own ? 'Their email, optional' : 'Your email', input('holderEmail', { type: 'email', required: !own }))]

function openItem(state, p) {
  const d = dialog(p.name, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(p.cover, tone[p.cover]), h('span', {}, left(p))), h('p', {}, `Serial ${p.serial} · ${p.vendor} · bought ${p.bought}${p.price ? ' · ' + cash(p.price) : ''}${p.holder ? ' · with ' + p.holder : ''}`), p.receipt ? h('a', { href: p.receipt, target: '_blank', rel: 'noopener noreferrer' }, 'Receipt') : badge('no receipt on file', 'warn'), h('a', { href: '/?item=' + p.token, target: '_blank' }, 'Their page'),
    p.claim ? h('p', {}, `Claim ${p.claim} is ${p.stage}.`) : form([field('What is wrong?', h('textarea', { name: 'fault', rows: 3, required: true }))], 'Open a claim', async (v) => { await api(`/products/${p.id}/claim`, 'POST', v); d.close(); await state.show() }),
    state.me.role === 'owner' && h('button', { onclick: guard(async () => { if (!confirm('Remove this item from the vault? Its claims are kept.')) return; await api(`/products/${p.id}/writeoff`, 'POST', {}); d.close(); await state.show() }) }, 'Write off')))
}

const screens = {
  vault: { label: 'Vault', async render(state) {
    const d = await api('/products')
    const add = () => { const x = dialog('Register an item', form(itemFields(true), 'Register', async (v) => { await api('/products', 'POST', { ...v, months: Number(v.months), price: toCents(v.price || 0) }); x.close(); await state.show() })) }
    const rows = d.products.filter((p) => `${p.name} ${p.serial} ${p.holder}`.toLowerCase().includes(find.toLowerCase()))
    const search = input('find', { value: find, placeholder: 'Name, serial or person', 'aria-label': 'Search', onchange: (e) => { find = e.target.value; state.show() } })
    return [head('Vault', search, h('button', { onclick: () => downloadCsv('warranties.csv', [['Product', 'Serial', 'Vendor', 'Bought', 'Cover ends', 'Holder'], ...d.products.map((p) => [p.name, p.serial, p.vendor, p.bought, p.ends, p.holder])]) }, 'Export'), h('button', { onclick: guard(async () => { const r = await api('/warn', 'POST', {}); toast(r.sent ? `Warned about ${r.sent}` : 'Nothing new ending') }) }, 'Send warnings'), h('button', { class: 'primary', onclick: add }, 'Register')),
      h('div', { class: 'stats' }, stat('Items', d.summary.items), stat('Ending soon', d.summary.ending), stat('Value under cover', cash(d.summary.covered)), stat('Recovered by claims', cash(d.summary.recovered))),
      h('div', { class: 'drawers' }, rows.map((p) => h('button', { class: 'drawer ' + p.cover, onclick: () => openItem(state, p) }, h('span', { class: 'dial', style: `--p:${Math.max(0, Math.min(100, p.daysLeft / (p.months * 30.4) * 100))}%` }), h('span', { class: 'what' }, h('b', {}, p.name), h('small', {}, `${p.serial}${p.holder ? ' · ' + p.holder : ''}`)), h('small', {}, left(p)), p.claim ? badge('claim ' + p.claim, 'warn') : h('span')))), !rows.length && h('p', { class: 'muted' }, find ? 'Nothing matches.' : 'Register your first item.')]
  } },
  claims: { label: 'Claims', async render(state) {
    const rows = await api('/claims')
    const open = (c) => () => { const d = dialog(`Claim ${c.n}: ${c.name}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(c.stage, tone[c.stage]), !c.in_cover && badge('opened out of cover', 'bad')), h('p', {}, c.fault), h('p', { class: 'muted' }, `${c.vendor} · serial ${c.serial}${c.reference ? ' · their ref ' + c.reference : ''}`), h('ol', {}, c.notes.map((n) => h('li', {}, n.note, h('small', { class: 'muted' }, ` — ${n.who}, ${when(n.at)}`)))), c.stage !== 'resolved' && form([field('What happened', input('note', { required: true })), h('div', { class: 'row' }, field('Stage', select('stage', ['claimed', 'repairing', 'resolved'].map((s) => [s, s]), c.stage)), field('Vendor’s reference', input('reference', { value: c.reference })), field('Value recovered', input('recovered', { type: 'number', step: '0.01', value: c.recovered / 100 })))], 'Update', async (v) => { await api('/claims/' + c.n, 'POST', { ...v, recovered: toCents(v.recovered || 0) }); d.close(); await state.show() }))) }
    return [head('Claims'), table(['#', 'Opened', 'Item', 'Fault', 'Stage', 'Recovered'], rows.map((c) => tr([c.n, c.opened, c.name, c.fault.slice(0, 80), badge(c.stage, tone[c.stage]), cash(c.recovered)], open(c))), 'No claims.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Organisation'), form([field('Name', input('organisation', { value: state.data.organisation, required: true })), field('Email for warnings and claims', input('alertEmail', { type: 'email', value: state.data.alertEmail ?? '' })), field('Warn this many days before cover ends', input('warnDays', { type: 'number', value: state.data.warnDays })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('a', { href: '/?register', target: '_blank' }, 'Customer registration page')), await adminCards(state.show))]
  } },
}

async function registerPage() {
  const a = await api('/public/about')
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, a.organisation), h('h1', {}, 'Register your warranty'), form(itemFields(false), 'Register', async (v) => { await api('/public/register', 'POST', { ...v, months: Number(v.months) }); swap(root, h('div', { class: 'page card' }, h('h1', {}, 'Registered'), h('p', {}, 'Check your email for your link.'))) })))
}
async function itemPage(token, given) {
  const p = given ?? await api('/public/item/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, p.organisation), h('h1', {}, p.name), h('div', { class: 'row' }, badge(p.cover, tone[p.cover]), h('span', {}, `Serial ${p.serial} · covered to ${p.ends}`)), p.claims.map((c) => h('p', {}, badge(c.stage, tone[c.stage]), ` Claim ${c.n}: ${c.fault}`)), p.cover !== 'expired' && !p.claims.some((c) => c.stage !== 'resolved') && form([field('Something wrong?', h('textarea', { name: 'fault', rows: 3, required: true }))], 'Make a claim', async (v) => { await itemPage(token, await api(`/public/item/${token}/claim`, 'POST', v)); toast('Claim sent') })))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Warranty Vault', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.organisation, ...s } } })
guard(() => (q.has('item') ? itemPage(q.get('item')) : q.has('register') ? registerPage() : app.show()))()
