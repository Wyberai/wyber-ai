import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { booked: 'warn', arrived: 'good', done: 'good', 'no show': 'bad', cancelled: 'bad' }
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const sun = () => h('div', { class: 'sun' }, h('i'), h('i'), h('i'))

async function bookPage() {
  const d = await api('/public/menu')
  const what = select('treatment', d.treatments.map((t) => [t.id, `${t.name}, ${t.minutes} min, ${money(t.price, d.currency)}`]), d.treatments[0]?.id)
  const when = input('date', { type: 'date', value: d.today, min: d.today })
  const list = h('div', { class: 'row times' }), picked = h('div')
  const choose = (time, who) => { const who_ = select('stylist', who.map((w) => [w.id, w.name]), who[0].id); picked.replaceChildren(form([h('p', {}, `${when.value} at ${time}`), field('With', who_), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true })))], 'Book', async (v) => { const r = await api('/public/book', 'POST', { treatment: what.value, date: when.value, time, stylist: who_.value, name: v.name, email: v.email, phone: v.phone }); location.search = '?booking=' + r.token })) }
  const fill = guard(async () => { picked.replaceChildren(); const r = await api(`/public/times?treatment=${what.value}&date=${when.value}`); const patch = d.treatments.find((t) => t.id === what.value)?.patch; list.replaceChildren(...(r.times.length ? r.times.map((s) => h('button', { onclick: () => choose(s.time, s.who) }, s.time)) : [h('p', {}, 'Fully booked that day.')])); if (patch) picked.append(h('p', { class: 'card' }, 'Colour needs a patch test at least two days before.')); if (!r.times.length) picked.append(form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Join the waitlist', async (v) => { await api('/public/wait', 'POST', { treatment: what.value, date: when.value, ...v }); toast('We will email you if a time opens') })) })
  what.addEventListener('change', fill)
  when.addEventListener('change', fill)
  swap(root, h('div', { class: 'page stack' }, sun(), h('h1', {}, d.salon), h('p', {}, `Appointments that run on time. With ${d.stylists.join(' and ')}.`), h('div', { class: 'card stack' }, h('div', { class: 'row' }, field('Treatment', what), field('Day', when)), list, picked)))
  if (d.treatments.length) await fill()
}
async function bookingPage(token, given) {
  const b = given ?? await api('/public/booking/' + token)
  swap(root, h('div', { class: 'page stack' }, sun(), h('div', { class: 'card stack' }, h('p', {}, b.salon), h('h1', {}, b.delay ? b.expected : b.time), h('b', {}, `${b.treatment} with ${b.stylist}, ${b.date}`), b.delay > 0 && badge(`running ${b.delay} min late (was ${b.time})`, 'warn'), badge(b.state, tone[b.state]), h('p', {}, money(b.price, b.currency)), b.canCancel ? h('button', { onclick: guard(async () => { if (confirm('Cancel the appointment?')) await bookingPage(token, await api(`/public/booking/${token}/cancel`, 'POST', {})) }) }, 'Cancel') : b.state === 'booked' && h('small', {}, `Within ${b.notice} hours: please ring to change it.`))))
}

const screens = {
  day: { label: 'Day', async render(state) {
    const d = await api('/day' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const lateBy = (b) => () => { const n = input('minutes', { type: 'number', value: 15, min: 5 }); const x = dialog(`Running late: ${b.name}`, form([field('Minutes', n)], 'Tell everyone affected', async () => { const r = await post(`/bookings/${b.id}/late`, { minutes: Number(n.value) }); x.close(); toast(`${r.told} client(s) told`) })) }
    const card = (b) => h('article', { class: 'slot', style: `--min:${b.first + b.gap + b.last}` }, h('div', { class: 'row' }, h('b', {}, `${hhmm(b.start)}${b.delay ? ` → ${hhmm(b.start + b.delay)}` : ''}`), badge(b.state, tone[b.state])), h('span', {}, `${b.name} · ${b.treatment}`), b.gap > 0 && h('small', {}, `free ${hhmm(b.start + b.first)}–${hhmm(b.start + b.first + b.gap)} while it develops`), b.notes && h('small', {}, b.notes), b.no_shows > 0 && badge(`${b.no_shows} no show(s)`, 'bad'), h('div', { class: 'row' }, d.date === d.today && b.state === 'booked' && [h('button', { class: 'primary', onclick: guard(() => post(`/bookings/${b.id}/state`, { state: 'arrived' })) }, 'Arrived'), h('button', { onclick: lateBy(b) }, 'Late'), h('button', { onclick: guard(() => post(`/bookings/${b.id}/state`, { state: 'no show' })) }, 'No show')], d.date === d.today && b.state === 'arrived' && h('button', { class: 'primary', onclick: guard(() => post(`/bookings/${b.id}/state`, { state: 'done' })) }, `Done ${money(b.price, d.currency)}`), b.state === 'booked' && h('button', { onclick: guard(async () => { if (confirm('Cancel it?')) await post(`/bookings/${b.id}/cancel`) }) }, 'Cancel')))
    return [head('Day', when, h('a', { href: '/?book', target: '_blank' }, 'Booking page')), h('div', { class: 'cols' }, d.stylists.map((s) => h('section', { class: 'card stack' }, h('h2', {}, s.name), d.bookings.filter((b) => b.stylist === s.id).map(card), !d.bookings.some((b) => b.stylist === s.id) && h('p', { class: 'muted' }, 'Nothing booked.')))), d.waiting.length > 0 && h('h2', {}, 'Waitlist'), d.waiting.length > 0 && table(['Day', 'Who', 'Wants', ''], d.waiting.map((w) => tr([w.date, `${w.name}, ${w.email}`, w.treatment_name, w.told ? badge('told', 'good') : ''])), '')]
  } },
  clients: { label: 'Clients', async render(state) {
    const d = await api('/day')
    const edit = (c) => () => { const x = dialog(c ? c.name : 'New client', form([h('div', { class: 'row' }, field('Name', input('name', { required: true, value: c?.name ?? '' })), field('Email', input('email', { type: 'email', required: true, value: c?.email ?? '' })), field('Phone', input('phone', { required: true, value: c?.phone ?? '' }))), field('Notes: formula, allergies, likes', h('textarea', { name: 'notes', rows: 3 }, c?.notes ?? '')), h('label', { class: 'row' }, input('patch', { type: 'checkbox' }), 'Patch test done now, no reaction so far')], 'Save', async (v) => { await api('/clients', 'POST', { ...v, patch: !!v.patch }); x.close(); await state.show() })) }
    return [head('Clients', h('button', { class: 'primary', onclick: edit(null) }, 'New client')), table(['Name', 'Phone', 'Patch test', 'No shows', 'Notes', ''], d.clients.map((c) => tr([c.name, c.phone, c.patch_tested ? c.patch_tested.slice(0, 10) : '', c.no_shows || '', c.notes, h('button', { onclick: edit(c) }, 'Edit')])), 'No clients yet.')]
  } },
  services: { label: 'Services', owner: true, async render(state) {
    const d = await api('/day')
    const save = async (path, body) => { await api(path, 'POST', body); toast('Saved'); await state.show() }
    return [head('Services'), table(['Treatment', 'Work', 'Gap', 'Finish', 'Price', 'Patch test'], d.treatments.map((t) => tr([t.name, t.first, t.gap || '', t.last || '', money(t.price, d.currency), t.patch ? 'needed' : ''])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Treatment', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true }))), h('div', { class: 'row' }, field('Minutes of work', input('first', { type: 'number', value: 30 })), field('Developing gap', input('gap', { type: 'number', value: 0 })), field('Minutes to finish', input('last', { type: 'number', value: 0 })), h('label', { class: 'row' }, input('patch', { type: 'checkbox' }), 'Patch test'), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Not offered'))], 'Add or update', (v) => save('/treatments', { ...v, price: toCents(v.price), first: Number(v.first), gap: Number(v.gap), last: Number(v.last), patch: !!v.patch, off: !!v.off }))), h('h2', {}, 'Team'), table(['Name', 'Days', 'Hours'], d.stylists.map((s) => tr([s.name, s.days, `${s.starts}–${s.ends}`])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Days (1 Mon, 0 Sun)', input('days', { value: '2,3,4,5,6' })), field('Starts', input('starts', { type: 'time', value: '09:00' })), field('Ends', input('ends', { type: 'time', value: '17:00' })))], 'Add or update person', (v) => save('/stylists', v)))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Salon'), form([field('Name', input('salon', { value: s.salon, required: true })), h('div', { class: 'row' }, field('Patch test hours before', input('patchHours', { type: 'number', value: s.patchHours })), field('Hours notice to cancel', input('notice', { type: 'number', value: s.notice })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Salon Sunday', screens, load: async () => { const s = await api('/settings'); return { title: s.salon, ...s } } })
guard(() => (q.has('book') ? bookPage() : q.has('booking') ? bookingPage(q.get('booking')) : app.show()))()
