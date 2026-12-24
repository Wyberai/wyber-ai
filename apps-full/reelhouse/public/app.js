import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'on sale': 'good', 'few left': 'warn', 'sold out': 'bad' }

const seatMap = (rows, width, taken, picked, onpick) => h('div', { class: 'house' }, h('div', { class: 'silver' }, 'screen'), Array.from({ length: rows }, (_, r) => h('div', { class: 'seats' }, h('small', {}, String.fromCharCode(65 + r)), Array.from({ length: width }, (_, c) => { const name = String.fromCharCode(65 + r) + (c + 1); const gone = taken.includes(name); return h('button', { class: 'seat' + (gone ? ' gone' : ''), disabled: gone || !onpick, 'aria-label': 'Seat ' + name, 'aria-pressed': String(picked?.has(name) ?? false), onclick: onpick && ((e) => onpick(name, e.currentTarget)) }) }))))

async function listingPage() {
  const l = await api('/public/listing')
  const dates = [...new Set(l.shows.map((s) => s.date))]
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, l.cinema), dates.map((d) => h('section', {}, h('h2', {}, d), h('div', { class: 'bill' }, l.shows.filter((s) => s.date === d).map((s, i) => h('button', { class: 'poster', style: `--i:${i}`, disabled: s.stage === 'sold out', onclick: guard(() => pick(s.id)) }, h('b', {}, s.film), h('small', {}, `${s.rating} · ${s.minutes} min · ${s.screen}`), h('span', {}, `${s.time} · ${money(s.price, l.currency)}`), badge(s.stage, tone[s.stage])))))), !l.shows.length && h('p', {}, 'Nothing on sale yet.')))
}
async function pick(sid) {
  const s = await api('/public/shows/' + sid)
  const picked = new Set()
  const total = h('b', {}, 'Choose your seats')
  const toggle = (name, btn) => { picked.has(name) ? picked.delete(name) : picked.size < 8 ? picked.add(name) : toast('8 seats at most', 'bad'); btn.setAttribute('aria-pressed', String(picked.has(name))); total.textContent = picked.size ? `${[...picked].join(', ')} · ${money(picked.size * s.price, s.currency)}` : 'Choose your seats' }
  swap(root, h('div', { class: 'page stack' }, h('button', { onclick: guard(listingPage) }, '← All films'), h('h1', {}, s.film), h('p', {}, `${s.date} at ${s.time}, ${s.screen}`), seatMap(s.rows, s.width, s.taken, picked, toggle), total, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Book, pay at the door', async (v) => { const r = await api('/public/book', 'POST', { ...v, show: s.id, seats: [...picked] }); location.search = '?ticket=' + r.token })))
}
async function ticketPage(token, given) {
  const t = given ?? await api('/public/ticket/' + token)
  swap(root, h('div', { class: 'page stub card stack' }, h('p', {}, t.cinema), h('h1', {}, t.film), h('p', {}, `${t.date} · ${t.time} · ${t.screen}`), h('div', { class: 'code' }, t.code), h('p', {}, t.state === 'cancelled' ? 'Cancelled' : `Seats ${t.seats.join(', ')} · ${money(t.total, t.currency)}`), badge(t.state, t.state === 'cancelled' ? 'bad' : 'good'), t.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel these seats?')) await ticketPage(token, await api(`/public/ticket/${token}/cancel`, 'POST', {})) }) }, 'Cancel')))
}

const screens = {
  programme: { label: 'Programme', async render(state) {
    const d = await api('/house')
    const open = (s) => guard(async () => {
      const full = await api('/shows/' + s.id)
      const x = dialog(`${s.film} · ${s.date} ${s.time}`, h('div', { class: 'stack' }, seatMap(full.rows, full.width, full.taken), s.date === d.today && form([field('Ticket code', input('code', { required: true }))], 'Admit', async (v) => { const r = await api(`/shows/${s.id}/admit`, 'POST', v); toast(`${r.name}: ${r.seats.join(', ')} · take ${money(r.due, d.currency)}`); x.close(); await state.show() }), table(['Code', 'Name', 'Seats', ''], full.bookings.map((b) => tr([b.code, b.name, b.seats, b.state === 'used' ? badge('in', 'good') : ''])), 'No bookings.'), state.me.role === 'owner' && h('button', { onclick: guard(async () => { if (confirm('Cancel this screening and tell everyone?')) { await api(`/shows/${s.id}/cancel`, 'POST', {}); x.close(); await state.show() } }) }, 'Cancel screening')))
    })
    const add = () => { const x = dialog('New screening', form([field('Film', input('film', { required: true })), h('div', { class: 'row' }, field('Certificate', input('rating', { value: 'PG' })), field('Minutes', input('minutes', { type: 'number', value: 110 }))), h('div', { class: 'row' }, field('Screen', select('screen', d.screens.map((s) => [s.id, s.name]), d.screens[0]?.id)), field('Day', input('date', { type: 'date', value: d.today })), field('Time', input('time', { type: 'time', value: '19:30' }))), field('Ticket price', input('price', { type: 'number', step: '0.01', value: '9.00' }))], 'Schedule', async (v) => { await api('/shows', 'POST', { ...v, minutes: Number(v.minutes), price: toCents(v.price) }); x.close(); await state.show() })) }
    return [head('Programme', h('a', { href: '/?films', target: '_blank' }, 'Booking page'), h('button', { class: 'primary', onclick: add }, 'New screening')), table(['Day', 'Time', 'Film', 'Screen', 'Sold', ''], d.shows.map((s) => tr([s.date, s.time, s.film, s.screen_name, h('div', { class: 'fill' }, h('i', { style: `width:${(s.sold / s.size) * 100}%` }), h('span', {}, `${s.sold}/${s.size}`)), badge(s.stage, tone[s.stage])], open(s))), 'Nothing scheduled.')]
  } },
  office: { label: 'Box office', owner: true, async render(state) {
    const [rows, d] = [await api('/office'), await api('/house')]
    return [head('Box office'), table(['Film', 'Tickets', 'Takings'], rows.map((r) => tr([r.film, r.tickets, money(r.takings, d.currency)])), 'No tickets yet.'), h('h2', {}, 'Screens'), table(['Name', 'Rows', 'Seats in a row'], d.screens.map((s) => tr([s.name, s.rows, s.width])), 'No screens yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Rows', input('rows', { type: 'number', value: 8 })), field('Seats in a row', input('width', { type: 'number', value: 12 })))], 'Add screen', async (v) => { await api('/screens', 'POST', { name: v.name, rows: Number(v.rows), width: Number(v.width) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Cinema'), form([field('Name', input('cinema', { value: s.cinema, required: true })), h('div', { class: 'row' }, field('Minutes between films', input('turnaround', { type: 'number', value: s.turnaround })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Reelhouse', screens, load: async () => { const s = await api('/settings'); return { title: s.cinema, ...s } } })
guard(() => (q.has('films') ? listingPage() : q.has('ticket') ? ticketPage(q.get('ticket')) : app.show()))()
