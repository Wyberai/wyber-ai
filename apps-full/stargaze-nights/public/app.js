import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', few: 'warn', full: 'bad', waiting: 'warn', go: 'good', off: 'bad', booked: 'good', cancelled: 'bad', 'refund due': 'warn', refunded: 'bad' }
const sky = () => h('div', { class: 'sky' }, Array.from({ length: 36 }, (_, i) => h('i', { style: `left:${(i * 37) % 100}%;top:${(i * 53) % 90}%;animation-delay:${(i % 9) / 3}s` })), h('span', {}, '🔭'))
const disc = (m) => h('div', { class: 'row' }, h('span', { class: 'moon', style: `--lit:${m.lit}%` }), h('small', {}, `${m.name}, ${m.lit}% lit`))

async function nightsPage() {
  const d = await api('/public/nights')
  const book = (n) => () => { const x = dialog(`${n.date}: ${n.target}`, form([h('div', { class: 'row' }, field('People', input('people', { type: 'number', value: 2, min: 1, max: 8 })), field(`Telescopes, ${money(n.scope_fee, d.currency)} each`, input('scopes', { type: 'number', value: 0, min: 0, max: n.scopes_left }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Book', async (v) => { const r = await api('/public/book', 'POST', { ...v, night: n.id, people: Number(v.people), scopes: Number(v.scopes) }); x.close(); location.search = '?booking=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, sky(), h('h1', {}, d.club), h('p', {}, `Telescopes and a dark field. ${d.field}.`), h('div', { class: 'nights' }, d.nights.map((n) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, n.date), badge(n.call === 'go' ? 'going ahead' : n.stage, n.call === 'go' ? 'good' : tone[n.stage])), h('b', {}, `${n.target}, ${n.time}`), disc(n.moon), n.note && h('small', {}, n.note), h('small', {}, `${money(n.price, d.currency)} a person · ${n.left} places · ${n.scopes_left} telescopes`), h('small', {}, `If cloudy: ${n.backup}`), h('button', { class: 'primary', disabled: !n.left, onclick: book(n) }, 'Book'))), !d.nights.length && h('p', {}, 'No nights planned yet.')), d.seen.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Seen lately'), d.seen.map((s) => h('small', {}, `${s.object} (${s.date}) · `)))))
}
async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  swap(root, h('div', { class: 'page stack' }, sky(), h('div', { class: 'card stack' }, h('p', {}, b.club), h('h1', {}, b.ref), badge(b.state === 'booked' ? (b.call === 'go' ? 'going ahead' : 'waiting for the sky') : b.state, b.state === 'booked' ? (b.call === 'go' ? 'good' : 'warn') : tone[b.state]), h('b', {}, `${b.date} at ${b.time}: ${b.target}`), disc(b.moon), h('p', {}, b.field), b.note && h('p', {}, b.note), h('small', {}, `${b.people} people, ${b.scopes} telescopes, ${money(b.total, b.currency)} at the gate. Bring warm layers and a red torch.`), b.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel your places?')) await bookingPage(token, await api(`/public/booking/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  nights: { label: 'Nights', async render(state) {
    const d = await api('/field')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const call = (n, what, label) => () => { const x = dialog(`${label}: ${n.date}`, form([field('Note to everyone', input('note'))], 'Send', async (v) => { await post(`/nights/${n.id}/call`, { call: what, note: v.note }); x.close(); toast('Everyone told') })) }
    const saw = (n) => () => { const x = dialog('Log a sighting', form([field('What was seen', input('object', { required: true })), field('Note', input('note'))], 'Log', async (v) => { await post(`/nights/${n.id}/sighting`, v); x.close() })) }
    return [head('Nights', h('a', { href: '/?nights', target: '_blank' }, 'Public page')), d.nights.map((n) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${n.date} ${n.target}`), badge(n.call, tone[n.call]), disc(n.moon), stat('Booked', `${n.places - n.left} / ${n.places}`)), n.date >= d.today && n.call !== 'off' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: call(n, 'go', 'Clear sky') }, 'We are on'), n.date !== n.backup && h('button', { onclick: call(n, 'move', 'Move to the backup') }, 'Cloud: move'), h('button', { onclick: call(n, 'off', 'Call off') }, 'Call off')), n.date <= d.today && h('button', { onclick: saw(n) }, 'Log sighting'), n.sightings.map((s) => h('small', {}, `${s.object} — ${s.who}`)), table(['Ref', 'Name', 'People', 'Scopes', 'Pays', 'State', ''], n.bookings.map((b) => tr([b.ref, b.name, b.people, b.scopes, money(b.total, d.currency), badge(b.arrived ? 'arrived' : b.state, b.arrived ? 'good' : tone[b.state]), b.state === 'refund due' ? h('button', { onclick: guard(() => post(`/bookings/${b.id}/refunded`)) }, 'Refunded') : b.state === 'booked' && !b.arrived && n.date === d.today ? h('button', { onclick: guard(() => post(`/bookings/${b.id}/arrived`)) }, 'Here') : ''])), 'No bookings.')))]
  } },
  plan: { label: 'Plan', owner: true, async render(state) {
    return [head('Plan a night'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Night', input('date', { type: 'date', required: true })), field('If cloudy', input('backup', { type: 'date', required: true })), field('Time', input('time', { type: 'time', value: '20:00' }))), h('div', { class: 'row' }, field('Looking for', input('target', { required: true })), field('Places', input('places', { type: 'number', value: 30 })), field('Telescopes', input('scopes', { type: 'number', value: 6 })), field('Price a person', input('price', { type: 'number', step: '0.01', value: 8 })), field('Telescope fee', input('scope_fee', { type: 'number', step: '0.01', value: 5 })))], 'Add night', async (v) => { await api('/nights', 'POST', { ...v, places: Number(v.places), scopes: Number(v.scopes), price: toCents(v.price), scope_fee: toCents(v.scope_fee) }); state.view = 'nights'; await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: s.club, required: true })), field('Where to come', input('field', { value: s.field, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Stargaze Nights', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => (q.has('nights') ? nightsPage() : q.has('booking') ? bookingPage(q.get('booking')) : app.show()))()
