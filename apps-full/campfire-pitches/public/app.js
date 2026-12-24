import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { free: 'good', held: 'warn', booked: 'warn', closed: 'bad', cancelled: 'bad', lapsed: 'bad' }
const fire = () => h('div', { class: 'night' }, Array.from({ length: 24 }, (_, i) => h('s', { style: `--x:${(i * 41) % 100};--y:${(i * 23) % 62};--i:${i}` })), h('div', { class: 'fire' }, h('i'), h('i'), h('i'), h('b')))

async function sitePage() {
  const d = await api('/public/site')
  const book = (p) => () => { const x = dialog(p.name, form([h('div', { class: 'row' }, field('Arrive', input('arrive', { type: 'date', min: d.today, required: true })), field('Leave', input('leave', { type: 'date', min: d.today, required: true }))), h('div', { class: 'row' }, field('People', input('people', { type: 'number', value: 2, min: 1, max: p.sleeps })), field(`Firewood, ${money(d.wood, d.currency)} a bag`, input('wood', { type: 'number', value: 1, min: 0 })), p.dogs ? h('label', { class: 'row' }, input('dog', { type: 'checkbox' }), 'Bringing a dog') : null), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true })), field('Car registration', input('reg')))], 'Hold it', async (v) => { const r = await api('/public/book', 'POST', { ...v, pitch: p.id, people: Number(v.people), wood: Number(v.wood), dog: !!v.dog }); x.close(); location.search = '?stay=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, fire(), h('h1', {}, d.site), d.bans.map((b) => h('p', { class: 'card ban' }, `Fire ban ${b.starts} to ${b.ends}: ${b.why}`)), h('div', { class: 'pitches' }, d.pitches.map((p) => h('article', { class: 'card stack' }, h('small', {}, `${p.field} · sleeps ${p.sleeps}${p.dogs ? ' · dogs welcome' : ''}`), h('h2', {}, p.name), h('p', {}, p.about), h('b', {}, `${money(p.night, d.currency)} a night, ${money(p.weekend, d.currency)} Fri and Sat`), p.busy.map((b) => h('small', {}, `taken ${b.arrive} to ${b.leave}`)), badge(p.stage === 'free' ? 'free tonight' : `${p.stage} tonight`, tone[p.stage]), h('button', { class: 'primary', onclick: book(p) }, 'Book'))))))
}
async function stayPage(token, given) {
  const s = given ?? await api('/public/stay/' + token)
  swap(root, h('div', { class: 'page stack' }, fire(), h('div', { class: 'card stack' }, h('p', {}, s.site), h('h1', {}, s.pitch), h('b', {}, `${s.ref}: ${s.arrive} to ${s.leave}`), h('p', {}, `${s.people} people${s.dog ? ', one dog' : ''}${s.wood ? `, ${s.wood} bag(s) of wood` : ''} · ${money(s.total, s.currency)}`), badge(s.state === 'held' ? `held until ${new Date(s.hold_until).toLocaleString()}` : s.state, tone[s.state] ?? 'good'), s.ban && h('p', { class: 'ban' }, `No open fires: ${s.ban.why}`), ['held', 'booked'].includes(s.state) && h('button', { onclick: guard(async () => { if (confirm('Cancel the booking?')) await stayPage(token, await api(`/public/stay/${token}/cancel`, 'POST', {})) }) }, 'Cancel'))))
}

const screens = {
  arrivals: { label: 'Arrivals', async render(state) {
    const d = await api('/site')
    const move = (s, to) => guard(async () => { await api(`/stays/${s.id}/state`, 'POST', { to }); await state.show() })
    return [head('Arrivals', h('a', { href: '/?site', target: '_blank' }, 'Booking page'), h('button', { onclick: () => window.print() }, 'Print')), table(['Arrive', 'Leave', 'Pitch', 'Who', 'Party', 'Total', 'State', ''], d.stays.map((s) => tr([s.arrive, s.leave, s.pitch_name, `${s.name}, ${s.phone}${s.reg ? `, ${s.reg}` : ''}`, `${s.people}${s.dog ? ' + dog' : ''}${s.wood ? `, ${s.wood} wood` : ''}`, money(s.total, d.currency), badge(s.arrived ? 'on site' : s.state, s.arrived ? 'good' : tone[s.state]), h('div', { class: 'row' }, s.state === 'held' && h('button', { class: 'primary', onclick: move(s, 'booked') }, 'Paid'), s.state === 'booked' && !s.arrived && s.arrive <= d.today && h('button', { class: 'primary', onclick: move(s, 'arrived') }, 'Arrived'), !s.arrived && h('button', { onclick: move(s, 'cancelled') }, 'Cancel'))])), 'No one booked.'), h('h2', {}, 'Fire bans'), d.bans.map((b) => h('div', { class: 'card row' }, h('b', {}, `${b.starts} to ${b.ends}`), h('span', {}, b.why), h('button', { onclick: guard(async () => { await api(`/bans/${b.id}/lift`, 'POST', {}); await state.show() }) }, 'Lift'))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('From', input('starts', { type: 'date', value: d.today })), field('To', input('ends', { type: 'date', value: d.today })), field('Why', input('why', { required: true, placeholder: 'Dry grass' })))], 'Ban fires and tell guests', async (v) => { const r = await api('/bans', 'POST', v); await state.show(); toast(`${r.told} booking(s) told`) }))]
  } },
  pitches: { label: 'Pitches', owner: true, async render(state) {
    const d = await api('/site')
    return [head('Pitches'), table(['Pitch', 'Field', 'Sleeps', 'Night', 'Fri and Sat', 'Tonight'], d.pitches.map((p) => tr([p.name, p.field, p.sleeps, money(p.night, d.currency), money(p.weekend, d.currency), badge(p.stage, tone[p.stage])])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Pitch', input('name', { required: true })), field('Field', input('field', { required: true })), field('Sleeps', input('sleeps', { type: 'number', value: 4 }))), h('div', { class: 'row' }, field('Night', input('night', { type: 'number', step: '0.01', value: 22 })), field('Fri and Sat night', input('weekend', { type: 'number', step: '0.01', value: 28 })), h('label', { class: 'row' }, input('dogs', { type: 'checkbox' }), 'Dogs'), h('label', { class: 'row' }, input('closed', { type: 'checkbox' }), 'Closed')), field('About', input('about', { required: true }))], 'Add or update pitch', async (v) => { await api('/pitches', 'POST', { ...v, sleeps: Number(v.sleeps), night: toCents(v.night), weekend: toCents(v.weekend), dogs: !!v.dogs, closed: !!v.closed }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Site'), form([field('Name', input('site', { value: s.site, required: true })), h('div', { class: 'row' }, field('Firewood a bag, cents', input('wood', { type: 'number', value: s.wood })), field('Hold lasts, hours', input('holdHours', { type: 'number', value: s.holdHours })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Campfire Pitches', screens, load: async () => { const s = await api('/settings'); return { title: s.site, ...s } } })
guard(() => (q.has('site') ? sitePage() : q.has('stay') ? stayPage(q.get('stay')) : app.show()))()
