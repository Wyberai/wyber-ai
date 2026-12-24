import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'on sale': 'good', 'last seats': 'warn', 'sold out': 'bad', reserved: 'warn', paid: 'good', released: 'bad' }
const ROWS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const curtain = () => h('div', { class: 'curtain' }, h('span', {}, '🎭'), h('i'), h('i'))
const seatMap = (m, cls) => h('div', { class: 'map' }, h('div', { class: 'stageline' }, 'STAGE'), Array.from({ length: m.rows }, (_, r) => h('div', { class: 'seatrow' }, h('small', {}, ROWS[r]), Array.from({ length: m.per_row }, (_, i) => cls(ROWS[r] + (i + 1), r)))))

async function showsPage() {
  const d = await api('/public/shows')
  const buy = (s) => async () => {
    const m = await api('/public/map/' + s.id)
    const picked = new Set()
    const info = h('p', {}, 'Tap seats, or leave them and we choose the best together.')
    const map = seatMap(m, (seat, r) => { const b = h('button', { type: 'button', class: `seat ${m.taken.includes(seat) ? 'gone' : r < m.front_rows ? 'front' : ''}`, disabled: m.taken.includes(seat), title: seat, onclick: () => { if (picked.has(seat)) picked.delete(seat); else picked.add(seat); b.classList.toggle('mine'); info.textContent = picked.size ? `Chosen: ${[...picked].join(', ')}` : 'Tap seats, or leave them and we choose.' } }, seat.slice(1)); return b })
    const x = dialog(`${s.title}, ${s.date} ${s.time}`, h('div', { class: 'stack' }, map, info, h('small', {}, `Front rows ${money(m.front, d.currency)}, behind ${money(m.rear, d.currency)}, concessions ${d.concession}% off.`), form([h('div', { class: 'row' }, field('Tickets (if not choosing)', input('count', { type: 'number', value: 2, min: 1, max: 8 })), field('Of which concessions', input('concessions', { type: 'number', value: 0, min: 0 }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Reserve', async (v) => { const r = await api('/public/reserve', 'POST', { show: s.id, seats: [...picked], count: Number(v.count), concessions: Number(v.concessions), name: v.name, email: v.email }); x.close(); location.search = '?order=' + r.token })))
  }
  swap(root, h('div', { class: 'page stack' }, curtain(), h('h1', {}, d.theatre), h('p', {}, `Community theatre, best seats first. Pay at the box office within ${d.payHours} hours.`), h('div', { class: 'shows' }, d.shows.map((s) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, s.title), badge(s.stage, tone[s.stage])), h('b', {}, `${s.date} at ${s.time}`), h('p', {}, s.about), h('small', {}, `${money(s.rear, d.currency)} to ${money(s.front, d.currency)} · ${s.left} seats left`), h('button', { class: 'primary', disabled: !s.left, onclick: guard(buy(s)) }, 'Choose seats'))), !d.shows.length && h('p', {}, 'The next production is in rehearsal.'))))
}
async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const send = async (body) => orderPage(token, await api('/public/order/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, curtain(), h('div', { class: 'card stack ticket' }, h('p', {}, o.theatre), h('h1', {}, o.ref), badge(o.state, tone[o.state]), h('b', {}, `${o.title}, ${o.date} at ${o.time}`), h('h2', {}, o.seats.map((s) => `${s.seat}${s.concession ? ' (conc)' : ''}`).join('  ')), h('p', {}, `${money(o.total, o.currency)}${o.state === 'paid' ? ' paid' : ' to pay at the box office'}`), o.expires && h('small', {}, `Held until ${new Date(o.expires).toLocaleString()}`), o.others.length > 0 && h('div', { class: 'row' }, h('span', {}, 'Change night:'), o.others.map((s) => h('button', { onclick: guard(async () => { if (confirm(`Move to ${s.date} ${s.time}?`)) await send({ action: 'exchange', show: s.id }) }) }, `${s.date} ${s.time}`))), o.state === 'reserved' && h('button', { onclick: guard(async () => { if (confirm('Give the seats back?')) await send({ action: 'release' }) }) }, 'Release seats'))))
}

const screens = {
  box: { label: 'Box office', async render(state) {
    const d = await api('/box' + (state.sid ? '?show=' + state.sid : ''))
    if (!d.current) return [head('Box office'), h('p', {}, 'No performances. Add one under Performances.')]
    const c = d.current
    const which = select('show', d.shows.map((s) => [s.id, `${s.date} ${s.time} ${s.title}`]), c.id)
    which.addEventListener('change', async () => { state.sid = which.value; await state.show() })
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const taken = Object.fromEntries(c.taken.map((t) => [t.seat, t]))
    return [head('Box office', which, h('a', { href: '/?shows', target: '_blank' }, 'Public page')), h('div', { class: 'row' }, stat('Sold', `${c.taken.length} / ${c.rows * c.per_row}`), stat('Paid', money(c.takings, d.currency)), badge(c.stage, tone[c.stage])), h('div', { class: 'card' }, form([field('Booking reference at the door', input('ref', { required: true, placeholder: 'GR1001' }))], 'Admit', async (v) => { const r = await post('/admit', v); toast(`${r.admitted} in: ${r.seats.join(', ')}`) })), h('div', { class: 'card' }, seatMap(c, (seat) => h('span', { class: `seat ${taken[seat] ? (taken[seat].admitted ? 'in' : taken[seat].state === 'paid' ? 'gone' : 'mine') : ''}`, title: taken[seat] ? `${seat}: ${taken[seat].name} (${taken[seat].ref})` : seat }, seat.slice(1)))), table(['Ref', 'Name', 'Seats', 'Total', 'State', ''], c.orders.map((o) => tr([o.ref, o.name, o.seats.map((s) => s.seat).join(', '), money(o.total, d.currency), badge(o.state, tone[o.state]), o.state === 'reserved' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post(`/orders/${o.id}/pay`)) }, 'Paid'), h('button', { onclick: guard(() => post(`/orders/${o.id}/release`)) }, 'Release')) : ''])), 'No bookings.')]
  } },
  shows: { label: 'Performances', owner: true, async render(state) {
    const d = await api('/box')
    return [head('Performances'), table(['Day', 'Time', 'Show', 'Seats left'], d.shows.map((s) => tr([s.date, s.time, s.title, s.left])), 'None yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Show', input('title', { required: true })), field('About', input('about', { required: true })), field('Day', input('date', { type: 'date', required: true })), field('Time', input('time', { type: 'time', value: '19:30' }))), h('div', { class: 'row' }, field('Rows', input('rows', { type: 'number', value: 8 })), field('Seats a row', input('per_row', { type: 'number', value: 12 })), field('Front rows', input('front_rows', { type: 'number', value: 3 })), field('Front price', input('front', { type: 'number', step: '0.01', value: 18 })), field('Rear price', input('rear', { type: 'number', step: '0.01', value: 12 })))], 'Add performance', async (v) => { await api('/shows', 'POST', { ...v, rows: Number(v.rows), per_row: Number(v.per_row), front_rows: Number(v.front_rows), front: toCents(v.front), rear: toCents(v.rear) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Theatre'), form([field('Name', input('theatre', { value: s.theatre, required: true })), h('div', { class: 'row' }, field('Concession off %', input('concession', { type: 'number', value: s.concession })), field('Hold unpaid, hours', input('payHours', { type: 'number', value: s.payHours })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Greenroom Tickets', screens, load: async () => { const s = await api('/settings'); return { title: s.theatre, ...s } } })
guard(() => (q.has('shows') ? showsPage() : q.has('order') ? orderPage(q.get('order')) : app.show()))()
