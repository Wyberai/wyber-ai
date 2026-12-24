import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { vacant: 'warn', offered: '', tended: 'good', 'needs care': 'bad' }

function openPlot(state, p, d) {
  const post = async (what, body = {}) => { const r = await api(`/plots/${p.code}/${what}`, 'POST', body); x.close(); await state.show(); return r }
  const offer = d.offers.find((o) => o.plot === p.code)
  const x = dialog(`Plot ${p.code}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(p.stage, tone[p.stage]), h('span', {}, `${p.size} m² · ${cash(p.rent)} a year${p.water ? ' · near water' : ''}`)), p.tenant && h('p', {}, `${p.tenantName} since ${p.since}${p.owes ? ` · owes ${cash(p.owes)}` : ''}`), p.warned && badge('warned ' + p.warned, 'bad'), offer && h('p', {}, `Offered to ${offer.name} until ${offer.expires}`),
    p.stage === 'vacant' && h('button', { class: 'primary', onclick: guard(async () => { const r = await post('offer'); toast('Offered to ' + r.name) }) }, `Offer to next in line${d.waiting[0] ? ` (${d.waiting[0].name})` : ''}`),
    p.tenant && form([h('div', { class: 'row' }, field('Inspection', select('care', [['good', 'Well tended'], ['poor', 'Needs care']], p.care)), field('What needs doing', input('note')))], 'Record inspection', (v) => post('inspect', v)),
    p.tenant && state.me.role === 'owner' && h('div', { class: 'row' }, h('button', { onclick: guard(async () => { if (confirm('They have given the plot up?')) await post('release', { reason: 'gave up' }) }) }, 'Given up'), p.warned && h('button', { onclick: guard(async () => { if (confirm('End the tenancy for neglect?')) await post('release', { reason: 'neglect' }) }) }, 'End for neglect'))))
}

const screens = {
  plots: { label: 'Plots', async render(state) {
    const d = await api('/site')
    const boss = state.me.role === 'owner'
    const add = () => { const x = dialog('New plot', form([h('div', { class: 'row' }, field('Code', input('code', { required: true })), field('Size, m²', input('size', { type: 'number', value: 125 })), field('Yearly rent', input('rent', { type: 'number', value: 35 })))], 'Add', async (v) => { await api('/plots', 'POST', { code: v.code, size: Number(v.size), rent: toCents(v.rent) }); x.close(); await state.show() })) }
    return [head('Plots', h('a', { href: '/?apply', target: '_blank' }, 'Application page'), boss && h('button', { onclick: add }, 'New plot'), boss && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/rent', 'POST', {}); toast(`${r.raised} charge(s) raised`); await state.show() }) }, 'Raise this year’s rent')), h('div', { class: 'field-map' }, d.plots.map((p) => h('button', { class: `bed ${p.stage.replace(' ', '-')}${p.size > 200 ? ' big' : ''}`, onclick: () => openPlot(state, p, d) }, h('b', {}, p.code), h('small', {}, p.tenantName ?? p.stage), p.owes > 0 && h('small', {}, 'owes ' + cash(p.owes))))),
      h('h2', {}, 'Waiting list'), table(['Place', 'Name', 'Email'], d.waiting.map((w, i) => tr([i + 1, w.name, w.email])), 'Nobody waiting.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add to the list', async (v) => { await api('/waiting', 'POST', v); await state.show() }))]
  } },
  rent: { label: 'Rent', async render(state) {
    const d = await api('/site')
    return [head('Rent owed'), table(['Year', 'Plot', 'Name', 'Amount', ''], d.unpaid.map((c) => tr([c.year, c.plot, c.name, cash(c.amount), state.me.role === 'owner' && h('button', { onclick: guard(async () => { await api(`/charges/${c.id}/paid`, 'POST', {}); await state.show() }) }, 'Paid')])), 'Nothing owed.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Site'), form([field('Name', input('site', { value: state.data.site, required: true })), field('Days to answer an offer', input('offerDays', { type: 'number', value: state.data.offerDays })), field('Days’ notice after a warning', input('warnDays', { type: 'number', value: state.data.warnDays })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function applyPage() {
  const s = await api('/public/site')
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, s.site), h('p', {}, s.vacant ? `${s.vacant} plot(s) free. ` : 'All plots are taken. ', `${s.waiting} waiting.`), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Join the waiting list', async (v) => { await api('/public/apply', 'POST', v); swap(root, h('div', { class: 'page card' }, h('h1', {}, 'You are on the list'), h('p', {}, 'Your own link is in your email.'))) })))
}
async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  currency = m.currency
  const reply = (accept) => guard(async () => mePage(token, await api('/public/me/' + token, 'POST', { accept })))
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, m.site), h('h1', {}, m.name), m.place && h('p', {}, `You are number ${m.place} on the waiting list.`), m.offer && h('div', { class: 'card stack' }, h('b', {}, `Plot ${m.offer.plot.code} is offered to you`), h('span', {}, `${m.offer.plot.size} m² · ${cash(m.offer.plot.rent)} a year · answer by ${m.offer.expires}`), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: reply(true) }, 'Accept'), h('button', { onclick: reply(false) }, 'Not this one'))), m.plots.map((p) => h('p', {}, `Your plot: ${p.code} (${p.size} m²)`, p.warned && badge('needs attention since ' + p.warned, 'bad'))), m.charges.length > 0 && table(['Year', 'Plot', 'Rent', ''], m.charges.map((c) => tr([c.year, c.plot, cash(c.amount), c.paid ? badge('paid', 'good') : badge('due', 'warn')])), '')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Allotly', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.site, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : q.has('apply') ? applyPage() : app.show()))()
