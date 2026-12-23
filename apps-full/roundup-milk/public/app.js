import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const root = $('#root')
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const tone = { loaded: '', skipped: 'warn', delivered: 'good' }
const bottles = () => h('div', { class: 'crate' }, Array.from({ length: 6 }, (_, i) => h('i', { style: `--i:${i}` })))

async function customerPage(token, given) {
  const d = given ?? await api('/public/house/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.dairy)), h('main', { class: 'stack' }, bottles(), h('p', {}, `${d.name}, ${d.address}`), sheet('Coming up', d.coming.map((c) => h('p', {}, `${c.date}: ${c.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}`)), !d.coming.length && h('p', { class: 'muted' }, 'Nothing in the next week.')), sheet(`This month ${money(d.bill.total, d.currency)}`, d.bill.lines.map((l) => h('p', { class: 'muted' }, `${l.date} ${l.what}`))), sheet('Going away?', form([field('From', input('from', { type: 'date', required: true })), field('Until', input('to', { type: 'date', required: true }))], 'Pause deliveries', async (v) => customerPage(token, await api(`/public/house/${token}/pause`, 'POST', v)))))))
}

const tabs = {
  round: { label: 'Round', icon: '🥛', async render(state) {
    const d = await api('/round')
    const post = (s, what, body = {}) => guard(async () => { await send(`/drops/${s.id}/${what}`, 'POST', body); await state.show() })
    const done = d.stops.filter((s) => s.stage !== 'loaded').length
    return [bottles(), ring(done, d.stops.length, 'doorsteps'), d.load.length > 0 && sheet('Still on the float', d.load.map((l) => h('div', { class: 'row between' }, h('span', {}, l.name), h('b', {}, l.qty)))), ...d.stops.map((s) => sheet('', h('div', { class: 'row between' }, h('h2', {}, s.address), badge(s.stage, tone[s.stage])), h('p', {}, s.items.map((i) => `${i.qty} × ${i.name}`).join(', ')), h('p', { class: 'muted' }, [s.name, s.note, s.reason].filter(Boolean).join(' · ')), s.stage === 'loaded' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post(s, 'delivered') }, 'Delivered'), h('button', { onclick: () => { const x = dialog('Skip this one', form([field('Why', input('reason', { required: true, value: 'Gate locked' }))], 'Skip', async (v) => { x.close(); await post(s, 'skipped', v)() })) } }, 'Skip')))), !d.stops.length && sheet('', h('p', {}, 'No deliveries today. Add houses on the Houses tab.')), d.tomorrow.length > 0 && sheet('Load for tomorrow', d.tomorrow.map((l) => h('p', { class: 'muted' }, `${l.qty} × ${l.name}`)))]
  } },
  houses: { label: 'Houses', icon: '🏠', async render(state) {
    const d = await api('/houses')
    const order = (x) => () => { const box = dialog(`Order for ${x.address}`, form([field('Item', select('good', d.goods.map((g) => [g.id, `${g.name} ${money(g.price, d.currency)}`]), d.goods[0].id)), field('How many (0 to stop)', input('qty', { type: 'number', value: 1, min: 0 })), h('div', { class: 'row' }, DAYS.map((n, i) => h('label', {}, input('d' + i, { type: 'checkbox', checked: i > 0 }), n)))], 'Save order', async (v) => { await api(`/houses/${x.id}/order`, 'POST', { good: v.good, qty: Number(v.qty), days: DAYS.map((_, i) => (v['d' + i] ? i : null)).filter((n) => n !== null) }); box.close(); await state.show() })) }
    const away = (x) => () => { const box = dialog('Pause', form([field('From', input('from', { type: 'date', required: true })), field('Until', input('to', { type: 'date', required: true }))], 'Pause', async (v) => { await api(`/houses/${x.id}/pause`, 'POST', v); box.close(); await state.show() })) }
    return [...d.houses.map((x) => sheet('', h('h2', {}, x.address), h('p', { class: 'muted' }, `${x.name}${x.note ? ' · ' + x.note : ''} · this month ${money(x.month.total, d.currency)}`), Object.entries(x.orders).map(([g, o]) => h('p', {}, `${o.qty} × ${d.goods.find((y) => y.id === g)?.name}: ${o.days.map((n) => DAYS[n]).join(' ')}`)), x.away.map((a) => h('p', { class: 'error' }, `Paused ${a.from_} to ${a.to_}`)), h('div', { class: 'row' }, h('button', { onclick: order(x) }, 'Order'), h('button', { onclick: away(x) }, 'Pause'), h('button', { class: 'ghost', 'aria-label': 'Earlier in the round', onclick: guard(async () => { await api(`/houses/${x.id}/up`, 'POST', {}); await state.show() }) }, '↑')), h('a', { href: `/?house=${x.token}`, target: '_blank' }, 'Customer link'))), sheet('Add a house', form([field('Address', input('address', { required: true })), field('Name', input('name', { required: true })), field('Doorstep note', input('note'))], 'Add', async (v) => { await api('/houses', 'POST', v); await state.show() })), state.me.role === 'owner' && sheet('Prices', form([field('Item', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true }))], 'Save price', async (v) => { await api('/goods', 'POST', { name: v.name, price: toCents(v.price) }); await state.show() }))]
  } },
}

const token = new URLSearchParams(location.search).get('house')
if (token) guard(() => customerPage(token))()
else phone({ root, appName: 'Roundup Milk', tabs }).show()
