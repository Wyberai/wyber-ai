import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { available: 'good', busy: 'warn', ended: 'bad', 'waiting for gift': 'warn', received: 'warn', wrapped: 'good', posted: 'good', cancelled: 'bad' }
const parcel = (paper = '#27386b', ribbon = '#caa23a') => h('div', { class: 'parcel', style: `--paper:${paper};--ribbon:${ribbon}` }, h('i'), h('b'), h('span', {}, '🎀'))
const swatch = (c) => h('span', { class: 'swatch', style: `--c:${c}` })

async function orderPage() {
  const d = await api('/public/shop')
  const papers = d.papers.filter((p) => p.kind === 'paper' && p.has), ribbons = d.papers.filter((p) => p.kind === 'ribbon' && p.has)
  let preview = parcel(papers[0]?.colour, ribbons[0]?.colour)
  const f = form([h('div', { class: 'row' }, field('Size', select('service', d.services.map((s) => [s.id, `${s.size}: ${s.about}, ${money(s.price, d.currency)} + ${money(s.postage, d.currency)} post`]), d.services[0]?.id)), field('Paper', select('paper', papers.map((p) => [p.id, p.name + (p.plenty ? '' : ' (nearly gone)')]), papers[0]?.id)), field('Ribbon', select('ribbon', ribbons.map((p) => [p.id, p.name]), ribbons[0]?.id))), h('div', { class: 'row' }, field('Who is it for', input('to_name', { required: true })), field('Their address', input('to_address', { required: true })), field('Arrive by', input('arrive', { type: 'date', required: true }))), field('Gift message', input('message')), h('div', { class: 'row' }, field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Order', async (v) => { const r = await api('/public/order', 'POST', v); location.search = '?job=' + r.token })
  f.addEventListener('change', (e) => { const p = d.papers.find((x) => x.id === e.target.value); if (!p) return; preview.style.setProperty(p.kind === 'paper' ? '--paper' : '--ribbon', p.colour) })
  swap(root, h('div', { class: 'page stack' }, preview, h('h1', {}, d.shop), h('p', {}, 'Gifts wrapped and posted. Send or drop off the gift and we do the rest.'), badge(d.stage, tone[d.stage]), h('div', { class: 'card' }, f)))
}
async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const steps = ['waiting for gift', 'received', 'wrapped', 'posted']
  swap(root, h('div', { class: 'page stack' }, parcel(...j.colours), h('div', { class: 'card stack' }, h('p', {}, j.shop), h('h1', {}, j.ref), badge(j.state, tone[j.state]), h('div', { class: 'steps' }, steps.map((s, i) => h('span', { class: i <= steps.indexOf(j.state) ? 'on' : '' }, s))), h('b', {}, `${j.size}, ${j.paper} with ${j.ribbon}`), h('p', {}, `For ${j.to_name}, to arrive by ${j.arrive}`), j.message && h('p', {}, `“${j.message}”`), h('small', {}, `${money(j.total, j.currency)}${j.paid ? ' paid' : ' to pay'}`), j.tracking && h('b', {}, `Tracking ${j.tracking}`), j.state === 'waiting for gift' && h('div', { class: 'stack' }, h('small', {}, `We need the gift before ${j.send_by}.`), h('button', { onclick: guard(async () => { if (confirm('Cancel the order?')) await jobPage(token, await api(`/public/job/${token}/cancel`, 'POST', {})) }) }, 'Cancel')))))
}

const screens = {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const next = { 'waiting for gift': ['received', 'Gift is here'], received: ['wrapped', 'Wrapped'] }
    const send = (j) => () => { const x = dialog(`Post ${j.ref}`, form([field('Tracking number', input('tracking', { required: true }))], 'Posted', async (v) => { await post(`/jobs/${j.id}/posted`, v); x.close() })) }
    return [head('Bench', h('a', { href: '/?order', target: '_blank' }, 'Public page')), h('div', { class: 'row' }, badge(d.stage, tone[d.stage]), stat('Due today', `${d.due} / ${d.perDay}`)), h('div', { class: 'jobs' }, d.jobs.map((j) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, j.ref), badge(j.late ? 'late' : j.state, j.late ? 'bad' : tone[j.state])), h('b', {}, `${j.size} · ${j.paper_name} · ${j.ribbon_name}`), h('small', {}, `${j.name} → ${j.to_name}`), h('small', {}, `Post by ${j.send_by}, arrive ${j.arrive}`), j.message && h('small', {}, `Card: ${j.message}`), h('div', { class: 'row' }, !j.paid && h('button', { onclick: guard(() => post(`/jobs/${j.id}/paid`)) }, `Paid ${money(j.total, d.currency)}`), next[j.state] && h('button', { class: 'primary', onclick: guard(() => post(`/jobs/${j.id}/${next[j.state][0]}`)) }, next[j.state][1]), j.state === 'wrapped' && h('button', { class: 'primary', onclick: send(j) }, 'Post'), j.state === 'waiting for gift' && h('button', { onclick: guard(async () => { if (confirm('Cancel?')) await post(`/jobs/${j.id}/cancel`) }) }, 'Cancel')))), !d.jobs.length && h('p', { class: 'muted' }, 'Nothing on the bench.'))]
  } },
  stock: { label: 'Paper and sizes', async render(state) {
    const d = await api('/bench')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Paper and sizes'), table(['Name', 'Kind', 'Colour', 'Left'], d.papers.map((p) => tr([p.name, p.kind, swatch(p.colour), badge(p.stock, p.stock <= 3 ? 'bad' : p.stock < 15 ? 'warn' : '')])), 'No stock.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Kind', select('kind', [['paper', 'Paper'], ['ribbon', 'Ribbon']], 'paper')), field('Colour', input('colour', { type: 'color', value: '#b3202c' })), field('In stock', input('stock', { type: 'number', value: 30 })))], 'Set stock', (v) => post('/papers', { ...v, stock: Number(v.stock) }))), table(['Size', 'About', 'Wrapping', 'Post', 'Paper used'], d.services.map((s) => tr([s.size, s.about, money(s.price, d.currency), money(s.postage, d.currency), s.units])), ''), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Size', input('size', { required: true })), field('About', input('about', { required: true })), field('Wrapping', input('price', { type: 'number', step: '0.01', required: true })), field('Post', input('postage', { type: 'number', step: '0.01', required: true })), field('Paper used', input('units', { type: 'number', value: 1 })))], 'Save size', (v) => post('/services', { ...v, price: toCents(v.price), postage: toCents(v.postage), units: Number(v.units) })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Parcel units a day', input('perDay', { type: 'number', value: s.perDay })), field('Days in the post', input('postDays', { type: 'number', value: s.postDays })), field('Taking orders (1 yes, 0 no)', input('open', { value: s.open })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Wrapworks', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('order') ? orderPage() : q.has('job') ? jobPage(q.get('job')) : app.show()))()
