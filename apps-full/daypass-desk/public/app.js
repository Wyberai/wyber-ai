import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', limited: 'warn', full: 'bad', held: 'warn', in: 'good', released: 'bad' }
const lamp = () => h('div', { class: 'lamp' }, h('i'), h('b'), h('span', {}, '☕'))

async function desksPage(date, token) {
  const d = await api('/public/desks' + (date ? '?date=' + date : ''))
  const me = token ? await api('/public/me/' + token) : null
  const when = input('date', { type: 'date', value: d.date, min: d.today })
  when.addEventListener('change', guard(() => desksPage(when.value, token)))
  const send = async (body) => { await api('/public/me/' + token, 'POST', body); await desksPage(d.date, token) }
  const bundle = input('useBundle', { type: 'checkbox', checked: (me?.days ?? 0) > 0 })
  swap(root, h('div', { class: 'page stack' }, lamp(), h('h1', {}, d.space), h('p', {}, me ? `Hello ${me.name}.` : 'A quiet desk for one day.'), me && h('div', { class: 'card stack' }, badge(`${me.days} bundle day(s)`, me.days ? 'good' : 'warn'), table(['Day', 'Desk', 'State', ''], me.passes.map((p) => tr([p.date, `${p.code}, ${p.zone}`, badge(p.state, tone[p.state]), p.state === 'held' && !p.paid ? h('button', { onclick: guard(() => send({ action: 'release', pass: p.id })) }, 'Release') : ''])), 'No desks booked.'), h('small', {}, `Unpaid day passes are held until ${d.holdUntil}.`)), h('div', { class: 'card row' }, field('Day', when), badge(d.closed ? 'closed' : d.stage, tone[d.stage]), me && me.days > 0 && h('label', { class: 'row' }, bundle, 'Use a bundle day')), h('div', { class: 'desks' }, d.desks.map((k) => h('article', { class: 'card stack' }, h('h2', {}, k.code), h('b', {}, k.zone), h('small', {}, k.features || 'plain desk'), h('p', {}, money(k.price, d.currency)), me && h('button', { class: 'primary', onclick: guard(() => send({ action: 'book', desk: k.id, date: d.date, useBundle: me.days > 0 && bundle.checked })) }, 'Take this desk')))), !me && h('div', { class: 'card' }, h('h2', {}, 'Get your booking link'), h('p', {}, `${d.bundleDays} days for ${money(d.bundlePrice, d.currency)} at the front desk.`), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Join', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token }))))
}

const screens = {
  floor: { label: 'Floor', async render(state) {
    const d = await api('/floor' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    return [head('Floor', when, h('a', { href: '/?desks', target: '_blank' }, 'Booking page')), h('div', { class: 'row' }, stat('Taken', d.desks.filter((k) => k.pass).length), stat('Taken today, money', money(d.takings, d.currency)), badge(d.stage, tone[d.stage])), h('div', { class: 'desks' }, d.desks.map((k) => h('article', { class: `card stack ${k.pass ? 'busy' : ''}` }, h('div', { class: 'row' }, h('h2', {}, k.code), k.off ? badge('closed', 'bad') : k.pass ? badge(k.pass.state, tone[k.pass.state]) : badge('free', 'good')), h('small', {}, `${k.zone} · ${k.features || 'plain'}`), k.pass && h('b', {}, k.pass.name), k.pass && h('div', { class: 'row' }, k.pass.state === 'held' && d.date === d.today && h('button', { class: 'primary', onclick: guard(() => post(`/passes/${k.pass.id}/arrive`)) }, 'Arrived'), k.pass.bundle ? badge('bundle', 'good') : k.pass.paid ? badge('paid', 'good') : h('button', { onclick: guard(() => post(`/passes/${k.pass.id}/paid`)) }, `Paid ${money(k.pass.price, d.currency)}`))))), h('div', { class: 'card' }, form([field('Member email', input('email', { type: 'email', required: true }))], 'Sell a bundle', async (v) => { const r = await post('/bundles', v); toast(`${r.days} days on their account`) }))]
  } },
  setup: { label: 'Desks', owner: true, async render(state) {
    const d = await api('/floor')
    return [head('Desks'), table(['Desk', 'Zone', 'Features', 'A day', ''], d.desks.map((k) => tr([k.code, k.zone, k.features, money(k.price, d.currency), k.off ? badge('closed', 'bad') : ''])), 'No desks.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Desk', input('code', { required: true })), field('Zone', input('zone', { required: true })), field('Features', input('features')), field('A day', input('price', { type: 'number', step: '0.01', required: true })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Closed'))], 'Add or update desk', async (v) => { await api('/desks', 'POST', { ...v, price: toCents(v.price), off: !!v.off }); await state.show() })), h('h2', {}, 'Members'), table(['Name', 'Email', 'Bundle days'], d.members.map((m) => tr([m.name, m.email, m.days])), 'No members yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Space'), form([field('Name', input('space', { value: s.space, required: true })), h('div', { class: 'row' }, field('Hold unpaid desks until', input('holdUntil', { type: 'time', value: s.holdUntil })), field('Days in a bundle', input('bundleDays', { type: 'number', value: s.bundleDays })), field('Bundle price, cents', input('bundlePrice', { type: 'number', value: s.bundlePrice })), field('Book ahead, days', input('daysAhead', { type: 'number', value: s.daysAhead })), field('Closed weekdays (0 Sunday, 9 none)', input('closed', { value: s.closed })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Daypass Desk', screens, load: async () => { const s = await api('/settings'); return { title: s.space, ...s } } })
guard(() => (q.has('desks') ? desksPage() : q.has('me') ? desksPage(undefined, q.get('me')) : app.show()))()
