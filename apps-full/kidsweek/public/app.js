import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', few: 'warn', full: 'bad', booked: 'good', waiting: 'warn' }
const balloons = () => h('div', { class: 'sky' }, ['#ff6b6b', '#ffd23f', '#4dabf7', '#51cf66', '#cc5de8'].map((c, i) => h('i', { style: `--c:${c};--i:${i}` })))
const campCard = (c, currency, ...more) => h('article', { class: 'card stack camp' }, h('h2', {}, c.name), h('small', {}, `ages ${c.min_age} to ${c.max_age} · ${money(c.day_price, currency)} a day`), h('p', {}, c.about), h('div', { class: 'days' }, c.perDay.map((d) => h('span', { class: d.left === 0 ? 'none' : d.left <= 3 ? 'few' : '' }, h('b', {}, d.left), d.date.slice(5)))), badge(c.stage, tone[c.stage]), ...more)

async function campsPage() {
  const d = await api('/public/camps')
  swap(root, h('div', { class: 'page stack' }, balloons(), h('h1', {}, d.club), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Your name', input('parent', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true })))], 'Make a family page to book', async (v) => { const r = await api('/public/register', 'POST', v); location.search = '?family=' + r.token })), h('div', { class: 'grid' }, d.camps.map((c) => campCard(c, d.currency))), !d.camps.length && h('p', {}, 'New weeks coming soon.')))
}
async function familyPage(token, given) {
  const d = given ?? await api('/public/family/' + token)
  const send = async (body) => { const r = await api('/public/family/' + token, 'POST', body); await familyPage(token, r); return r }
  const addChild = () => { const x = dialog('A child', form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Date of birth', input('born', { type: 'date', required: true }))), field('Medical and allergies (write none if none)', input('medical', { required: true })), field('Who may collect, names with commas', input('collectors', { required: true })), h('label', { class: 'row' }, input('photos', { type: 'checkbox' }), 'Photos are fine')], 'Save', async (v) => { await send({ action: 'child', ...v, photos: !!v.photos }); x.close() })) }
  const book = (c) => () => { if (!d.children.length) return toast('Add a child first', 'bad'); const who = select('child', d.children.map((k) => [k.id, k.name]), d.children[0].id); const boxes = c.perDay.filter((x) => x.date > d.today).map((x) => [x, h('input', { type: 'checkbox' })]); const dlg = dialog(c.name, form([field('For', who), h('div', { class: 'stack' }, boxes.map(([x, box]) => h('label', { class: 'row' }, box, `${x.date} (${x.left ? `${x.left} left` : 'waiting list'})`)))], 'Book', async () => { const r = await send({ action: 'book', camp: c.id, child: who.value, dates: boxes.filter(([, b]) => b.checked).map(([x]) => x.date) }); dlg.close(); toast(r.waiting ? `${r.waiting} day(s) on the waiting list` : 'Booked') })) }
  const owing = d.places.filter((p) => p.state === 'booked' && !p.paid).reduce((s, p) => s + p.price, 0)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.club), h('h1', {}, d.parent), h('div', { class: 'row' }, d.children.map((k) => badge(k.name)), h('button', { onclick: addChild }, 'Add child')), table(['Day', 'Child', 'Camp', 'State', 'Price', ''], d.places.map((p) => tr([p.date, p.child, p.camp, badge(p.state, tone[p.state]), `${money(p.price, d.currency)}${p.paid ? ' paid' : ''}`, h('button', { onclick: guard(() => send({ action: 'cancel', place: p.id })) }, 'Cancel')])), 'Nothing booked yet.'), owing > 0 && h('b', {}, `To pay: ${money(owing, d.currency)}`), h('div', { class: 'grid' }, d.camps.map((c) => campCard(c, d.currency, h('button', { class: 'primary', onclick: book(c) }, 'Book days'))))))
}

const screens = {
  register: { label: 'Register', async render(state) {
    const d = await api('/office' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const sign = async (p, body = {}) => { await api(`/places/${p.id}/sign`, 'POST', body); await state.show() }
    const collect = (p) => () => { const x = dialog(`Who is collecting ${p.child}?`, form([field('Name', input('collectedBy', { required: true }), )], 'Sign out', async (v) => { await sign(p, v); x.close() })) }
    return [head('Register', when, h('a', { href: '/?camps', target: '_blank' }, 'Camps page'), h('button', { onclick: () => window.print() }, 'Print')), h('p', {}, `${d.register.length} expected, ${d.register.filter((p) => p.signed_in && !p.signed_out).length} here now`), table(['Child', 'Camp', 'Medical', 'May collect', 'Parent', 'In', 'Out'], d.register.map((p) => tr([h('span', {}, p.child, !p.photos && ' (no photos)'), p.camp, p.medical.toLowerCase() === 'none' ? 'none' : badge(p.medical, 'bad'), p.collectors, `${p.parent}, ${p.phone}`, p.signed_in ?? (p.date === d.today ? h('button', { class: 'primary', onclick: guard(() => sign(p)) }, 'Sign in') : ''), p.signed_out ? `${p.signed_out}, ${p.collected_by}` : p.signed_in && p.date === d.today ? h('button', { onclick: collect(p) }, 'Sign out') : ''])), 'Nobody booked.')]
  } },
  camps: { label: 'Camps', async render(state) {
    const d = await api('/office')
    const boss = state.me.role === 'owner'
    return [head('Camps'), h('div', { class: 'grid' }, d.camps.map((c) => campCard(c, d.currency))), h('h2', {}, 'Owing'), table(['Parent', 'Email', 'Days', 'Total', ''], d.unpaid.map((u) => tr([u.parent, u.email, u.days, money(u.total, d.currency), h('button', { onclick: guard(async () => { await api(`/families/${u.id}/paid`, 'POST', {}); await state.show() }) }, 'Received')])), 'Nothing owing.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Camp', input('name', { required: true })), field('First day', input('starts', { type: 'date', required: true })), field('Weekdays', input('days', { type: 'number', value: 5 }))), h('div', { class: 'row' }, field('From age', input('min_age', { type: 'number', value: 5 })), field('To age', input('max_age', { type: 'number', value: 11 })), field('Places a day', input('places', { type: 'number', value: 20 })), field('Price a day', input('day_price', { type: 'number', step: '0.01', value: 35 }))), field('About', input('about', { required: true }))], 'Add camp', async (v) => { await api('/camps', 'POST', { ...v, days: Number(v.days), min_age: Number(v.min_age), max_age: Number(v.max_age), places: Number(v.places), day_price: toCents(v.day_price) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: s.club, required: true })), h('div', { class: 'row' }, field('Sibling discount, %', input('siblingOff', { type: 'number', value: s.siblingOff })), field('Days notice to cancel', input('notice', { type: 'number', value: s.notice })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Kidsweek', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => (q.has('camps') ? campsPage() : q.has('family') ? familyPage(q.get('family')) : app.show()))()
