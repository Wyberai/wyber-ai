import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { 'on shelf': 'good', 'in play': 'warn', 'missing pieces': 'bad', booked: 'warn', seated: 'good', done: '' }
const die = () => h('div', { class: 'die' }, ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'].slice(0, 3).map((f, i) => h('span', { style: `--i:${i}` }, f)))
const gameCard = (g, i, ...more) => h('article', { class: 'card stack box', style: `--i:${i}` }, h('h2', {}, g.name), h('small', {}, `${g.min_players}-${g.max_players} players · ${g.minutes} min · ${g.weight}`), h('p', {}, g.about), badge(g.stage, tone[g.stage]), ...more)

async function cafePage(q = {}) {
  const d = await api('/public/cafe?' + new URLSearchParams(q))
  const date = input('date', { type: 'date', value: d.date, min: d.today }), people = input('people', { type: 'number', value: d.people, min: 1, max: 20 })
  const again = guard(() => cafePage({ date: date.value, people: people.value }))
  date.addEventListener('change', again); people.addEventListener('change', again)
  const book = (t) => () => { const x = dialog(`${d.date} at ${t.slot}:00 for ${d.people}`, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Have a game waiting', select('game', [['', 'choose at the table'], ...d.games.filter((g) => t.games.includes(g.id)).map((g) => [g.id, g.name])], ''))], 'Book the table', async (v) => { const r = await api('/public/book', 'POST', { ...v, date: d.date, slot: t.slot, people: d.people }); x.close(); location.search = '?booking=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, die(), h('h1', {}, d.cafe), h('p', {}, `Reserve a table and a game. ${money(d.cover, d.currency)} a head, stay for your slot.`), h('div', { class: 'card row' }, field('Day', date), field('People', people), h('div', { class: 'row' }, d.times.map((t) => h('button', { class: t.free ? 'primary' : '', disabled: !t.free, onclick: book(t) }, `${t.slot}:00`)), !d.times.length && h('span', {}, 'No more times today.'))), h('div', { class: 'shelf' }, d.games.map((g, i) => gameCard(g, i)))))
}
async function bookingPage(token, given) {
  const d = given ?? await api('/public/booking/' + token)
  swap(root, h('div', { class: 'page card stack' }, die(), h('p', {}, d.cafe), h('h1', {}, `${d.date}, ${d.slot}:00`), h('p', {}, `${d.table} table for ${d.people}${d.game ? `, with ${d.game}` : ''}`), badge(d.state, tone[d.state]), d.state !== 'booked' && d.state !== 'cancelled' && h('div', { class: 'stack' }, d.tab.lines.map((l) => h('small', {}, `${l.qty} × ${l.item}`)), h('b', {}, `Tab ${money(d.tab.total, d.currency)}`)), d.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel the table?')) await bookingPage(token, await api(`/public/booking/${token}/cancel`, 'POST', {})) }) }, 'Cancel')))
}

const screens = {
  floor: { label: 'Floor', async render(state) {
    const d = await api('/floor' + (state.date ? '?date=' + state.date : ''))
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const order = (b) => () => { const x = dialog(`${b.tableName}: add`, form([h('div', { class: 'row' }, field('Item', select('item', d.menu.map((m) => [m.id, `${m.name} ${money(m.price, d.currency)}`]), d.menu[0]?.id)), field('How many', input('qty', { type: 'number', value: 1 })))], 'Add to tab', async (v) => { await post(`/bookings/${b.id}/add`, { item: v.item, qty: Number(v.qty) }); x.close() })) }
    const lend = (b) => () => { const x = dialog(`${b.tableName}: game`, form([field('Game', select('game', d.games.filter((g) => g.playing < g.copies).map((g) => [g.id, g.name]), ''))], 'Lend', async (v) => { await post(`/bookings/${b.id}/game`, v); x.close() })) }
    const close = (b) => () => { const x = dialog(`${b.tableName}: ${money(b.tab.total, d.currency)}`, form([h('div', { class: 'stack' }, h('small', {}, `Cover ${money(b.tab.cover, d.currency)}`), b.tab.lines.map((l) => h('small', {}, `${l.qty} × ${l.item} ${money(l.price * l.qty, d.currency)}`))), b.game && field(`Anything missing from ${b.gameName}?`, input('missing'))], 'Paid', async (v) => { await post(`/bookings/${b.id}/close`, v); x.close() })) }
    return [head('Floor', when, h('a', { href: '/?cafe', target: '_blank' }, 'Booking page')), h('p', {}, `Taken today: ${money(d.takings, d.currency)}`), table(['Time', 'Table', 'Who', 'People', 'Game', 'State', 'Tab', ''], d.bookings.map((b) => tr([`${b.slot}:00`, b.tableName, b.name, b.people, b.gameName ?? '', badge(b.state, tone[b.state]), money(b.tab.total, d.currency), b.state === 'booked' && b.date === d.today ? h('button', { class: 'primary', onclick: guard(() => post(`/bookings/${b.id}/seat`)) }, 'Seat') : b.state === 'seated' ? h('div', { class: 'row' }, h('button', { onclick: order(b) }, 'Order'), h('button', { onclick: lend(b) }, 'Game'), h('button', { class: 'primary', onclick: close(b) }, 'Bill')) : ''])), 'No bookings for this day.')]
  } },
  shelf: { label: 'Shelf', async render(state) {
    const d = await api('/floor')
    const boss = state.me.role === 'owner'
    return [head('Shelf'), h('div', { class: 'shelf' }, d.games.map((g, i) => gameCard(g, i, h('small', {}, `${g.playing} of ${g.copies} out`), g.missing && h('small', {}, `Missing: ${g.missing}`), g.missing && h('button', { onclick: guard(async () => { await api(`/games/${g.id}/found`, 'POST', {}); await state.show() }) }, 'Complete again')))), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Game', input('name', { required: true })), field('Players from', input('min_players', { type: 'number', value: 2 })), field('to', input('max_players', { type: 'number', value: 4 }))), h('div', { class: 'row' }, field('Minutes', input('minutes', { type: 'number', value: 45 })), field('Weight', select('weight', ['light', 'medium', 'heavy'].map((v) => [v, v]), 'light')), field('Copies', input('copies', { type: 'number', value: 1 }))), field('About', input('about', { required: true }))], 'Add or update game', async (v) => { await api('/games', 'POST', { ...v, min_players: Number(v.min_players), max_players: Number(v.max_players), minutes: Number(v.minutes), copies: Number(v.copies) }); await state.show() })), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Table', input('name', { required: true })), field('Seats', input('seats', { type: 'number', value: 4 })))], 'Add or update table', async (v) => { await api('/tables', 'POST', { name: v.name, seats: Number(v.seats) }); toast('Saved'); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Cafe'), form([field('Name', input('cafe', { value: s.cafe, required: true })), h('div', { class: 'row' }, field('Session start hours', input('slots', { value: s.slots })), field('Cover a head, cents', input('cover', { type: 'number', value: s.cover })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Boardgame Cafe', screens, load: async () => { const s = await api('/settings'); return { title: s.cafe, ...s } } })
guard(() => (q.has('cafe') ? cafePage() : q.has('booking') ? bookingPage(q.get('booking')) : app.show()))()
