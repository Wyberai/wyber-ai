import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'on sale': 'good', low: 'warn', 'sold out': 'bad', cancelled: 'bad' }

async function gigsPage() {
  const d = await api('/public/gigs')
  const buy = (g) => () => { const x = dialog(g.title, form([h('p', {}, `${money(g.total, d.currency)} each, all in (includes ${money(g.fee, d.currency)} booking fee).`), h('div', { class: 'row' }, field('Tickets', input('qty', { type: 'number', value: 2, min: 1, max: 6 }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Get tickets', async (v) => { const r = await api('/public/buy', 'POST', { ...v, qty: Number(v.qty), gig: g.id }); x.close(); location.search = '?order=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.barn), h('p', {}, 'The price you see is the price you pay.'), d.gigs.map((g, i) => h('article', { class: 'stub', style: `--i:${i}` }, h('div', { class: 'when' }, h('b', {}, g.date.slice(8)), h('small', {}, g.date.slice(0, 7))), h('div', { class: 'what' }, h('h2', {}, g.title), h('span', {}, `${g.act} · doors ${g.doors}`), badge(g.stage, tone[g.stage])), h('div', { class: 'buy' }, h('b', {}, money(g.total, d.currency)), ['on sale', 'low'].includes(g.stage) && h('button', { class: 'primary', onclick: buy(g) }, 'Tickets')))), !d.gigs.length && h('p', {}, 'No gigs announced yet.')))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const refund = (t) => guard(async () => { if (confirm('Refund this ticket?')) await orderPage(token, await api('/public/order/' + token, 'POST', { code: t.code })) })
  swap(root, h('div', { class: 'page stack' }, h('p', {}, o.barn), h('h1', {}, o.title), h('p', {}, `${o.act} · ${o.date}, doors ${o.doors}`), o.cancelled && badge('cancelled, refund on its way', 'bad'), o.tickets.map((t, i) => h('div', { class: 'stub' + (t.state === 'refunded' || t.used_at ? ' spent' : ''), style: `--i:${i}` }, h('div', { class: 'when' }, h('small', {}, 'admit'), h('b', {}, '1')), h('div', { class: 'what' }, h('b', { class: 'code' }, t.code), h('small', {}, t.used_at ? `used at ${t.used_at}` : t.state)), h('div', { class: 'buy' }, h('span', {}, money(t.paid, o.currency)), t.canRefund && h('button', { onclick: refund(t) }, 'Refund'))))))
}

const screens = {
  box: { label: 'Box office', async render(state) {
    const d = await api('/box')
    const door = (g) => () => { const x = dialog(`Door sale, ${g.title}`, form([h('div', { class: 'row' }, field('Tickets', input('qty', { type: 'number', value: 1 })), field('Name', input('name', { value: 'Door', required: true })), field('Email', input('email', { type: 'email', required: true })))], `Sell at ${money(g.total, d.currency)}`, async (v) => { const r = await api(`/gigs/${g.id}/door`, 'POST', { ...v, qty: Number(v.qty) }); x.close(); toast(r.codes.join(' ')); await state.show() })) }
    const scanner = (g) => () => { const out = h('div', { class: 'verdict' }); dialog(`Door, ${g.title}`, h('div', { class: 'stack' }, form([field('Ticket code', input('code', { required: true, autocomplete: 'off' }))], 'Check', async (v) => { const r = await api(`/gigs/${g.id}/scan`, 'POST', v); out.className = 'verdict ' + (r.admit ? 'yes' : 'no'); out.textContent = r.admit ? `Come in, ${r.why}` : r.why }), out)) }
    return [head('Box office', h('a', { href: '/?gigs', target: '_blank' }, 'Public page')), table(['Date', 'Gig', 'Sold', 'Inside', 'Price', ''], d.gigs.map((g) => tr([g.date, g.title, h('div', {}, `${g.sold}/${g.capacity} `, badge(g.stage, tone[g.stage])), g.came, money(g.total, d.currency), g.state === 'on' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: scanner(g) }, 'Door'), h('button', { onclick: door(g) }, 'Sell'), state.me.role === 'owner' && h('button', { onclick: guard(async () => { if (confirm(`Cancel ${g.title} and refund everyone?`)) { await api(`/gigs/${g.id}/cancel`, 'POST', {}); await state.show() } }) }, 'Cancel')) : ''])), 'No gigs yet.'), h('h2', {}, 'Orders'), table(['Name', 'Email', 'Gig', 'Codes', 'Where'], d.orders.map((o) => tr([o.name, o.email, o.title, o.codes, o.via])), 'No orders yet.')]
  } },
  money: { label: 'Settlements', owner: true, async render(state) {
    const [s, d] = [await api('/settlements'), await api('/box')]
    const add = () => { const x = dialog('New gig', form([h('div', { class: 'row' }, field('Title', input('title', { required: true })), field('Act', input('act', { required: true }))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today })), field('Doors', input('doors', { type: 'time', value: '19:30' })), field('Capacity', input('capacity', { type: 'number', value: 120 }))), h('div', { class: 'row' }, field('Ticket', input('price', { type: 'number', step: '0.01', value: 12 })), field('Booking fee', input('fee', { type: 'number', step: '0.01', value: 1 })), field('Costs', input('costs', { type: 'number', step: '0.01', value: 200 })), field("Act's share, %", input('split', { type: 'number', value: 70 })))], 'Put on sale', async (v) => { await api('/gigs', 'POST', { ...v, capacity: Number(v.capacity), price: toCents(v.price), fee: toCents(v.fee), costs: toCents(v.costs), split: Number(v.split) }); x.close(); await state.show() })) }
    return [head('Settlements', h('button', { class: 'primary', onclick: add }, 'New gig')), table(['Date', 'Gig', 'Sold', 'Came', 'Tickets', 'Fees', 'Costs', 'To the act', 'To the barn'], s.map((g) => tr([g.date, g.title, g.sold, g.came, money(g.face, d.currency), money(g.fees, d.currency), money(g.costs, d.currency), money(g.actShare, d.currency), money(g.barn, d.currency)])), 'No gigs yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Barn'), form([field('Name', input('barn', { value: s.barn, required: true })), h('div', { class: 'row' }, field('Refunds close, days before', input('refundDays', { type: 'number', value: s.refundDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Ticketbarn', screens, load: async () => { const s = await api('/settings'); return { title: s.barn, ...s } } })
guard(() => (q.has('gigs') ? gigsPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
