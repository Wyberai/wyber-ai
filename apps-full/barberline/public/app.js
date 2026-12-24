import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))

async function bookPage(pick = {}) {
  const m = await api('/public/menu')
  const service = m.services.find((s) => s.id === pick.service) ?? m.services[0]
  const barber = m.barbers.find((b) => b.id === pick.barber) ?? m.barbers[0]
  const date = pick.date || m.today
  const times = await api(`/public/times?barber=${barber.id}&service=${service.id}&date=${date}`)
  const go = (change) => guard(() => bookPage({ service: service.id, barber: barber.id, date, ...change }))
  const chip = (on, label, change) => h('button', { class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: go(change) }, label)
  const day = input('date', { type: 'date', value: date, min: m.today, max: m.last })
  day.addEventListener('change', () => go({ date: day.value })())
  const details = (t) => () => { const d = dialog(`${service.name} with ${barber.name}, ${t.time}`, form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book the chair', async (v) => { const r = await api('/public/book', 'POST', { ...v, barber: barber.id, service: service.id, date, start: t.start }); d.close(); location.search = '?visit=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('div', { class: 'pole' }), h('h1', {}, m.shop), h('div', { class: 'row' }, m.services.map((s) => chip(s.id === service.id, `${s.name} · ${money(s.price, m.currency)}`, { service: s.id }))), h('div', { class: 'row' }, m.barbers.map((b) => chip(b.id === barber.id, b.name, { barber: b.id }))), field('Day', day), h('div', { class: 'times' }, times.map((t, i) => h('button', { style: `--i:${i}`, onclick: details(t) }, t.time))), !times.length && h('div', { class: 'card' }, h('p', {}, 'Nothing free that day.'), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Tell me if a time opens', async (v) => { await api('/public/wait', 'POST', { ...v, date }); toast('We will write') }))))
}
async function visitPage(token, given) {
  const v = given ?? await api('/public/visit/' + token)
  const send = async (body) => visitPage(token, await api('/public/visit/' + token, 'POST', body))
  const move = async () => {
    const date = input('date', { type: 'date', value: v.date, min: v.today })
    const list = h('div', { class: 'times' })
    const load = guard(async () => { const times = await api(`/public/times?barber=${v.barber}&service=${v.service}&date=${date.value}`); list.replaceChildren(...times.map((t) => h('button', { onclick: guard(async () => { d.close(); await send({ date: date.value, start: t.start }) }) }, t.time))) })
    date.addEventListener('change', load)
    const d = dialog('Pick a new time', h('div', { class: 'stack' }, field('Day', date), list))
    await load()
  }
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, v.shop), h('h1', {}, `${v.date} · ${v.time}`), h('p', {}, `${v.serviceName} with ${v.barberName}, ${money(v.price, v.currency)}`), badge(v.state, v.state === 'booked' ? 'good' : 'warn'), v.canChange && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(move) }, 'Move'), h('button', { onclick: guard(async () => { if (confirm('Cancel your visit?')) await send({ action: 'cancel' }) }) }, 'Cancel'))))
}

const screens = {
  chairs: { label: 'Chairs', async render(state) {
    const d = await api('/diary' + (state.date ? '?date=' + state.date : ''))
    const day = input('date', { type: 'date', value: d.date })
    day.addEventListener('change', async () => { state.date = day.value; await state.show() })
    const open = (v) => guard(async () => { const x = dialog(`${v.time} ${v.name}`, h('div', { class: 'stack' }, h('p', {}, `${v.serviceName}, ${money(v.price, d.currency)} · ${v.email || 'walk-in'}`), v.missed > 0 && h('p', {}, badge(`missed ${v.missed} before`, 'warn')), v.state === 'booked' && h('div', { class: 'row' }, ['done', 'no show', 'cancelled'].map((s) => h('button', { onclick: guard(async () => { await api('/visits/' + v.id, 'POST', { state: s }); x.close(); await state.show() }) }, s))))) })
    const from = Math.min(...d.barbers.map((b) => b.opens), 540), to = Math.max(...d.barbers.map((b) => b.closes), 1020)
    const walkIn = () => { const x = dialog('Walk-in', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Barber', select('barber', d.barbers.map((b) => [b.id, b.name]), d.barbers[0]?.id)), field('Service', select('service', d.services.map((s) => [s.id, s.name]), d.services[0]?.id)), field('Time today', input('time', { type: 'time', step: 900, required: true })))], 'Add', async (v) => { await api('/walkins', 'POST', v); x.close(); state.date = d.today; await state.show() })) }
    return [head('Chairs', day, h('button', { class: 'primary', onclick: walkIn }, 'Walk-in'), h('a', { href: '/?book', target: '_blank' }, 'Booking page')), h('div', { class: 'floor' }, d.barbers.map((b) => h('section', {}, h('h2', {}, b.name), h('div', { class: 'column', style: `height:${(to - from) * 1.2}px` }, d.visits.filter((v) => v.barber === b.id).map((v) => h('button', { class: 'slot ' + v.state.replace(' ', '-'), style: `top:${(v.start - from) * 1.2}px;height:${v.minutes * 1.2 - 2}px`, onclick: open(v) }, h('b', {}, v.time), ` ${v.name}`)))))), d.waiting.length > 0 && h('p', {}, `Waiting for a time: ${d.waiting.map((w) => w.name).join(', ')}`)]
  } },
  takings: { label: 'Takings', owner: true, async render() {
    const [rows, d] = [await api('/takings'), await api('/diary')]
    return [head('Last 30 days'), table(['Barber', 'Visits', 'Takings', 'No shows'], rows.map((r) => tr([r.name, r.visits, money(r.total, d.currency), r.missed])), 'Nothing finished yet.')]
  } },
  team: { label: 'Team', owner: true, async render(state) {
    const d = await api('/diary')
    return [head('Team and services'), table(['Barber', 'Hours', 'Weekdays'], d.barbers.map((b) => tr([b.name, `${b.opensAt} to ${b.closesAt}`, b.days])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('From', input('opens', { type: 'time', value: '09:00' })), field('To', input('closes', { type: 'time', value: '18:00' })), field('Weekdays, 0 = Sunday (blank = left)', input('days', { value: '23456' })))], 'Add or update barber', async (v) => { await api('/barbers', 'POST', v); await state.show() })), table(['Service', 'Minutes', 'Price'], d.services.map((s) => tr([s.name, s.minutes, money(s.price, d.currency)])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Service', input('name', { required: true })), field('Minutes', input('minutes', { type: 'number', value: 30 })), field('Price', input('price', { type: 'number', step: '0.01', required: true })))], 'Add or update service', async (v) => { await api('/services', 'POST', { ...v, minutes: Number(v.minutes), price: toCents(v.price) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Book up to days ahead', input('ahead', { type: 'number', value: s.ahead })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Barberline', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('book') ? bookPage() : q.has('visit') ? visitPage(q.get('visit')) : app.show()))()
