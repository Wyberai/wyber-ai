import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const beds = () => h('div', { class: 'beds', 'aria-hidden': 'true' }, ['🥕', '🥬', '🍅', '🥒', '🌽'].map((v, i) => h('span', { style: `--i:${i}; left:${6 + i * 19}%` }, v)), h('i'))
const tone = { offered: 'warn', claimed: '', collected: 'good', 'gone over': 'bad' }

async function growerPage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const post = async (body) => growerPage(token, await api('/public/me/' + token, 'POST', body))
  const go = (body) => guard(() => post(body))
  const card = (o) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${o.what} · ${o.left} of ${o.qty} ${o.unit}`), badge(o.stage, tone[o.stage])), h('p', { class: 'muted' }, `${o.mine ? 'Yours' : o.from} · ${o.where} · by ${o.until}`), o.claims.map((c) => h('div', { class: 'row between' }, `${c.who} · ${c.qty}`, c.collected ? badge('collected', 'good') : h('button', { onclick: go({ what: 'collected', offer: o.id, claim: c.id }) }, 'Collected'))), o.mine && h('button', { class: 'ghost', onclick: () => { if (confirm('Withdraw this offer?')) go({ what: 'withdraw', offer: o.id })() } }, 'Withdraw'), o.claimed > 0 && h('p', {}, `You have claimed ${o.claimed}${o.collected ? ' (collected)' : ''} `, !o.collected && h('button', { class: 'ghost', onclick: go({ what: 'unclaim', offer: o.id }) }, 'Give back')), !o.mine && o.stage === 'offered' && h('button', { class: 'primary', onclick: () => { const qty = prompt(`How many of ${o.left}?`, '1'); if (qty) go({ what: 'claim', offer: o.id, qty })() } }, 'Claim some'))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.site} · ${d.name}`)), h('main', { class: 'stack' }, beds(), !d.approved ? sheet('Nearly in', h('p', {}, 'The site secretary will approve you. Save this page to your home screen.'), h('button', { onclick: guard(() => growerPage(token)) }, 'Check again')) : [sheet('Got too much of something?', form([field('What', input('veg', { required: true, placeholder: 'Courgettes' })), h('div', { class: 'row' }, field('How many', input('qty', { type: 'number', min: 1, value: 4 })), field('Of what', input('unit', { placeholder: 'courgettes' }))), field('Collect from', input('where', { required: true, placeholder: 'Box by my shed' })), field('Good for (days)', input('days', { type: 'number', min: 1, max: 30, value: 3 }))], 'Offer it', (v) => post({ ...v, what: 'offer' }))), ...d.offers.map(card), !d.offers.length && sheet('', h('p', {}, 'Nothing on offer yet.'))])))
}

function joinPage() {
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Allotment Swap')), h('main', { class: 'stack' }, beds(), sheet('Join the swap', form([field('Your name', input('name', { required: true })), field('Plot number', input('plot', { required: true }))], 'Join', async (v) => { const r = await api('/public/join', 'POST', v); location.href = `/?g=${r.token}` })))))
}

const tabs = {
  board: { label: 'Board', icon: '🥕', async render(state) {
    const d = await api('/board')
    return [beds(), sheet('', h('a', { href: '/?join', target: '_blank' }, 'Neighbours join here')), ...d.offers.slice(0, 40).map((o) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${o.what} · ${o.left} of ${o.qty} ${o.unit}`), badge(o.stage, tone[o.stage])), h('p', { class: 'muted' }, `${o.name}, plot ${o.plot} · ${o.where_} · by ${o.until}`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Take this offer down?')) { await api(`/offers/${o.id}`, 'DELETE'); await state.show() } }) }, 'Take down'))), !d.offers.length && sheet('', h('p', {}, 'Nothing offered yet.'))]
  } },
  people: { label: 'Growers', icon: '🧑‍🌾', async render(state) {
    const d = await api('/board')
    const post = (g, body) => guard(async () => { await api(`/growers/${g.id}`, 'POST', body); await state.show() })
    return [sheet('Plot holders', d.growers.map((g) => h('div', { class: 'row between' }, h('span', {}, `${g.name} · plot ${g.plot}`), state.me.role === 'owner' ? h('span', { class: 'row' }, !g.approved && h('button', { class: 'primary', onclick: post(g, {}) }, 'Approve'), h('button', { class: 'ghost', onclick: () => { if (confirm(`Remove ${g.name}?`)) post(g, { remove: true })() } }, 'Remove')) : badge(g.approved ? 'in' : 'waiting', g.approved ? 'good' : 'warn'))), !d.growers.length && h('p', {}, 'No one has joined yet.'))]
  } },
  shared: { label: 'Shared', icon: '🤝', async render() {
    const d = await api('/board')
    return [sheet('Saved from the compost heap', h('p', {}, d.shared.length ? 'Collected by neighbours so far.' : 'Collections will add up here.')), d.shared.length > 0 && bars('Collected', d.shared.map((x) => ({ name: `${x.what} (${x.unit})`, value: x.n })))]
  } },
}

const q = new URLSearchParams(location.search)
if (q.has('g')) guard(() => growerPage(q.get('g')))()
else if (q.has('join')) joinPage()
else phone({ root, appName: 'Allotment Swap', tabs }).show()
