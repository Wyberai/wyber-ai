import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { enquired: 'warn', offered: 'warn', booked: 'good', declined: 'bad', cancelled: 'bad', lapsed: '' }
const lantern = (i) => h('div', { class: 'lantern', style: `--i:${i}` }, h('i', {}))
const strip = (days) => h('div', { class: 'strip' }, days.map((d) => h('span', { class: d.free ? 'free' : 'taken', title: `${d.date} ${d.free ? 'free' : 'taken'}` }, Number(d.date.slice(8)))))
const chat = (list) => h('div', { class: 'chat' }, list.map((m) => h('p', { class: m.who }, m.body)))
const say = (send) => form([field('Message', input('message', { required: true }))], 'Send', send)

async function roomsPage() {
  const d = await api('/public/rooms')
  const ask = (r) => () => { const x = dialog(`Ask about the ${r.name}`, form([h('div', { class: 'row' }, field('Arrive', input('arrive', { type: 'date', min: d.today, required: true })), field('Leave', input('leave', { type: 'date', min: d.today, required: true })), field('Guests', input('guests', { type: 'number', value: Math.min(2, r.sleeps), min: 1, max: r.sleeps }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Anything to tell the host?', input('message'))], 'Send enquiry', async (v) => { const res = await api('/public/enquire', 'POST', { ...v, room: r.id, guests: Number(v.guests) }); x.close(); location.search = '?stay=' + res.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.house), h('p', {}, d.reply ? `Your host usually answers within ${d.reply} hour${d.reply > 1 ? 's' : ''}.` : 'Ask, and your host will answer.'), h('div', { class: 'rooms' }, d.rooms.map((r, i) => h('article', { class: 'card stack' }, lantern(i), h('h2', {}, r.name), h('p', {}, r.about), h('small', {}, `Sleeps ${r.sleeps} · ${r.min_nights} night minimum`), h('b', {}, `${money(r.rate, d.currency)} a night`), strip(r.next), h('button', { class: 'primary', onclick: ask(r) }, 'Ask the host'))))))
}
async function stayPage(token, given) {
  const s = given ?? await api('/public/stay/' + token)
  const send = async (body) => stayPage(token, await api('/public/stay/' + token, 'POST', body))
  swap(root, h('div', { class: 'page card stack' }, lantern(0), h('p', {}, s.house), h('h1', {}, s.room), h('p', {}, `${s.arrive} to ${s.leave}, ${s.guests} guest(s)`), h('b', {}, money(s.price, s.currency)), badge(s.state, tone[s.state]), s.state === 'offered' && h('button', { class: 'primary', onclick: guard(() => send({ action: 'confirm' })) }, 'Confirm this stay'), s.canCancel && h('button', { onclick: guard(async () => { if (confirm('Cancel?')) await send({ action: 'cancel' }) }) }, 'Cancel'), chat(s.messages), say((v) => send({ action: 'message', ...v }))))
}

const screens = {
  desk: { label: 'Desk', async render(state) {
    const d = await api('/desk')
    const post = async (s, path, body = {}) => { await api(`/stays/${s.id}${path}`, 'POST', body); await state.show() }
    const answer = (s) => () => { const x = dialog(`${s.name}, ${s.room_name}`, h('div', { class: 'stack' }, chat(s.messages), form([field('Price', input('price', { type: 'number', step: '0.01', value: (s.price / 100).toFixed(2) })), field('Message', input('message'))], 'Send offer', async (v) => { await post(s, '', { price: toCents(v.price), message: v.message }); x.close() }), h('button', { onclick: guard(async () => { await post(s, '', { decline: true }); x.close() }) }, 'Decline'))) }
    const open = (s) => () => { const x = dialog(`${s.name}, ${s.room_name}`, h('div', { class: 'stack' }, chat(s.messages), say(async (v) => { await post(s, '/message', v); x.close() }))) }
    const waiting = d.stays.filter((s) => s.state === 'enquired')
    const block = () => { const x = dialog('Block nights', form([field('Room', select('room', d.rooms.map((r) => [r.id, r.name]), d.rooms[0]?.id)), h('div', { class: 'row' }, field('From', input('arrive', { type: 'date', value: d.today })), field('To', input('leave', { type: 'date', required: true }))), field('Why', input('why', { required: true }))], 'Block', async (v) => { await api('/block', 'POST', v); x.close(); await state.show() })) }
    return [head('Desk', h('a', { href: '/?rooms', target: '_blank' }, 'Guest page'), h('button', { onclick: block }, 'Block nights')), h('h2', {}, `Waiting for you (${waiting.length})`), h('div', { class: 'rooms' }, waiting.map((s) => h('div', { class: 'card stack' }, s.late && badge('overdue', 'bad'), h('b', {}, s.name), h('span', {}, `${s.room_name}, ${s.arrive} to ${s.leave}, ${s.guests}`), chat(s.messages), h('button', { class: 'primary', onclick: answer(s) }, 'Answer'))), !waiting.length && h('p', { class: 'muted' }, 'All answered.')), h('h2', {}, 'Diary'), table(['Arrive', 'Leave', 'Room', 'Who', 'State', 'Price', ''], d.stays.filter((s) => s.state !== 'enquired').map((s) => tr([s.arrive, s.leave, s.room_name, s.name, badge(s.state, tone[s.state]), s.state === 'blocked' ? '' : money(s.price, d.currency), s.state === 'blocked' ? h('button', { onclick: guard(() => post(s, '/unblock')) }, 'Unblock') : h('div', { class: 'row' }, h('button', { onclick: open(s) }, 'Message'), s.state === 'booked' && s.leave <= d.today && !s.cleaned && h('button', { class: 'primary', onclick: guard(() => post(s, '/cleaned')) }, 'Cleaned'))])), 'Nothing booked yet.')]
  } },
  rooms: { label: 'Rooms', owner: true, async render(state) {
    const d = await api('/desk')
    return [head('Rooms'), h('p', {}, d.reply ? `Median reply: ${d.reply} h` : 'No replies yet.'), table(['Room', 'Sleeps', 'Night', 'Weekend', 'Cleaning', 'Minimum'], d.rooms.map((r) => tr([r.name, r.sleeps, money(r.rate, d.currency), money(r.weekend, d.currency), money(r.cleaning, d.currency), r.min_nights])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Room', input('name', { required: true })), field('Sleeps', input('sleeps', { type: 'number', value: 2 })), field('Minimum nights', input('min_nights', { type: 'number', value: 1 }))), h('div', { class: 'row' }, field('Night', input('rate', { type: 'number', step: '0.01', required: true })), field('Fri and Sat', input('weekend', { type: 'number', step: '0.01', required: true })), field('Cleaning', input('cleaning', { type: 'number', step: '0.01', value: 25 }))), field('Description', input('about', { required: true }))], 'Add or update room', async (v) => { await api('/rooms', 'POST', { ...v, sleeps: Number(v.sleeps), min_nights: Number(v.min_nights), rate: toCents(v.rate), weekend: toCents(v.weekend), cleaning: toCents(v.cleaning) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'House'), form([field('Name', input('house', { value: s.house, required: true })), h('div', { class: 'row' }, field('Answer within, hours', input('replyHours', { type: 'number', value: s.replyHours })), field('Offer holds, hours', input('holdHours', { type: 'number', value: s.holdHours })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Lantern Stays', screens, load: async () => { const s = await api('/settings'); return { title: s.house, ...s } } })
guard(() => (q.has('rooms') ? roomsPage() : q.has('stay') ? stayPage(q.get('stay')) : app.show()))()
