import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { fresh: 'good', resting: 'warn', 'last bags': 'bad', 'roasting soon': '' }
const bag = (c, i) => h('div', { class: 'bag', style: `--i:${i};--h:${(i * 83 + 20) % 360}` }, h('span', {}, c.name), h('small', {}, c.origin))

async function shopPage() {
  const s = await api('/public/coffees')
  const buy = (c, repeat) => () => { const d = dialog(repeat ? `${c.name}, on repeat` : c.name, form([h('div', { class: 'row' }, field('Bags of 250 g', select('bags', [1, 2, 3, 4, 6].map((n) => [n, String(n)]), 1)), repeat && field('Every', select('weeks', [[1, 'week'], [2, '2 weeks'], [4, '4 weeks']], 2))), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Address', input('address', { required: true }))], repeat ? 'Start' : 'Order, pay by invoice', async (v) => { const r = await api(repeat ? '/public/repeat' : '/public/order', 'POST', { ...v, coffee: c.id, bags: Number(v.bags), weeks: Number(v.weeks) }); d.close(); location.search = (repeat ? '?repeat=' : '?order=') + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, s.roaster), h('p', {}, 'Roasted in small batches. Sent from the oldest fresh roast.'), h('div', { class: 'counter' }, s.coffees.map((c, i) => h('article', { class: 'stack' }, bag(c, i), h('p', {}, c.notes), h('div', { class: 'row' }, h('b', {}, money(c.price, s.currency)), badge(c.stage, tone[c.stage])), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: buy(c, false) }, 'Order'), h('button', { onclick: buy(c, true) }, 'On repeat')))))))
}
async function orderPage(token) {
  const o = await api('/public/order/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, o.roaster), h('h1', {}, `${o.bags} × ${o.coffee}`), badge(o.state === 'sent' ? `sent ${o.sent}` : 'waiting for the roast', o.state === 'sent' ? 'good' : 'warn'), o.roasted && h('p', {}, `Roasted ${o.roasted}`), h('b', {}, money(o.total, o.currency))))
}
async function repeatPage(token, given) {
  const r = given ?? await api('/public/repeat/' + token)
  const send = (action) => guard(async () => repeatPage(token, await api('/public/repeat/' + token, 'POST', { action })))
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, r.roaster), h('h1', {}, `${r.bags} × ${r.coffee}`), badge(r.state, r.state === 'on' ? 'good' : 'warn'), h('p', {}, `Every ${r.weeks} week(s).${r.state === 'on' ? ` Next ${r.next}.` : ''}`), r.state !== 'stopped' && h('div', { class: 'row' }, r.state === 'on' && h('button', { onclick: send('skip') }, 'Skip one'), h('button', { class: 'primary', onclick: send(r.state === 'on' ? 'pause' : 'resume') }, r.state === 'on' ? 'Pause' : 'Resume'), h('button', { onclick: send('stop') }, 'Stop'))))
}

const screens = {
  roastery: { label: 'Roastery', async render(state) {
    const d = await api('/roastery')
    const sendIt = (o) => guard(async () => { await api(`/orders/${o.id}/send`, 'POST', {}); await state.show() })
    const roastForm = () => { const x = dialog('Log a roast', form([field('Coffee', select('coffee', d.coffees.map((c) => [c.id, `${c.name} (${(c.green_g / 1000).toFixed(1)} kg green)`]), d.coffees[0]?.id)), h('div', { class: 'row' }, field('Green, grams', input('green', { type: 'number', required: true })), field('Roasted, grams', input('out', { type: 'number', required: true })))], 'Record', async (v) => { const r = await api('/roasts', 'POST', { coffee: v.coffee, green: Number(v.green), out: Number(v.out) }); x.close(); toast(`${r.bags} bags, ${r.loss}% lost`); await state.show() })) }
    return [head('Roastery', h('a', { href: '/?shop', target: '_blank' }, 'Shop page'), h('button', { class: 'primary', onclick: roastForm }, 'Log roast')), d.plan.length > 0 && h('div', { class: 'card plan' }, h('h2', {}, 'Roast next'), d.plan.map((p) => h('p', {}, h('b', {}, p.name), ` about ${p.roastGrams} g green, ${p.short} bag(s) short`))), table(['Coffee', 'Bags', 'Name', 'Ordered', ''], d.orders.map((o) => tr([o.coffee_name, o.bags, o.name, o.ordered, o.state === 'waiting' ? h('button', { class: 'primary', onclick: sendIt(o) }, 'Sent') : badge(`sent ${o.sent}`, 'good')])), 'No orders.'), h('p', {}, `${d.repeats} repeat delivery(ies) running.`)]
  } },
  beans: { label: 'Beans', async render(state) {
    const d = await api('/roastery')
    return [head('Beans and roasts'), table(['Coffee', 'Green', 'Fresh bags', 'State', ''], d.coffees.map((c) => tr([c.name, `${(c.green_g / 1000).toFixed(1)} kg`, c.bags, badge(c.stage, tone[c.stage]), h('button', { onclick: guard(async () => { const g = prompt(`Green ${c.name} received, grams`); if (g) { await api(`/coffees/${c.id}/green`, 'POST', { grams: Number(g) }); await state.show() } }) }, 'Receive')])), 'No coffees yet.'), h('h2', {}, 'Roast log'), table(['Day', 'Coffee', 'Green g', 'Out g', 'Loss', 'Bags left', 'By'], d.roasts.map((r) => tr([r.date, r.coffee_name, r.green_g, r.out_g, `${Math.round((1 - r.out_g / r.green_g) * 100)}%`, `${r.left}/${r.bags}`, r.by])), 'Nothing roasted yet.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Origin', input('origin', { required: true })), field('Price per bag', input('price', { type: 'number', step: '0.01', required: true }))), field('Tasting notes', input('notes', { required: true }))], 'Add or update coffee', async (v) => { await api('/coffees', 'POST', { ...v, price: toCents(v.price) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Roaster'), form([field('Name', input('roaster', { value: s.roaster, required: true })), h('div', { class: 'row' }, field('Rest, days', input('restDays', { type: 'number', value: s.restDays })), field('Fresh for, days', input('freshDays', { type: 'number', value: s.freshDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Sipcart', screens, load: async () => { const s = await api('/settings'); return { title: s.roaster, ...s } } })
guard(() => (q.has('shop') ? shopPage() : q.has('order') ? orderPage(q.get('order')) : q.has('repeat') ? repeatPage(q.get('repeat')) : app.show()))()
