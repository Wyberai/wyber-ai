import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { booked: 'warn', 'on the way': 'warn', done: 'good', 'rain check': 'bad', cancelled: 'bad', today: 'good', 'this week': 'warn' }
const shine = () => h('div', { class: 'shine' }, h('span', {}, '🚗'), h('i'), h('b', {}, '✨'))

async function bookPage() {
  const d = await api('/public/packages')
  const pkg = select('package', d.packages.map((p) => [p.id, `${p.name}, from ${money(p.price, d.currency)}`]), d.packages[0]?.id)
  const size = select('size', [['small', 'Small or hatchback'], ['estate', 'Estate or SUV'], ['large', 'Large or 7 seats']], 'small')
  const pc = input('postcode', { required: true, placeholder: 'e.g. N1 4AB' }), when = input('date', { type: 'date', value: d.today, min: d.today })
  const out = h('div', { class: 'stack' })
  const look = async () => {
    if (!pc.value.trim()) throw new Error('Type your postcode')
    const r = await api(`/public/slots?package=${pkg.value}&size=${size.value}&postcode=${encodeURIComponent(pc.value)}&date=${when.value}`)
    if (!r.covered) return out.replaceChildren(h('p', {}, `We cover ${d.areas.join(', ')} for now.`))
    const start = select('start', r.slots.map((s) => [String(s.start), s.time]), String(r.slots[0]?.start))
    out.replaceChildren(h('div', { class: 'row' }, badge(r.stage, tone[r.stage]), h('b', {}, `${money(r.price, d.currency)}, about ${r.minutes} minutes`)), r.slots.length ? form([h('div', { class: 'row' }, field('Start', start), field('Registration', input('reg', { required: true }))), field('Where is the car?', input('address', { required: true })), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true }))), field('Anything we should know', input('note'))], 'Book', async (v) => { const b = await api('/public/book', 'POST', { ...v, start: Number(start.value), package: pkg.value, size: size.value, postcode: pc.value, date: when.value }); location.search = '?job=' + b.token }) : h('p', {}, 'No times that day. Try another.'))
  }
  swap(root, h('div', { class: 'page stack' }, shine(), h('h1', {}, d.company), h('p', {}, `Car cleaned where it sits. We cover ${d.areas.join(', ')}.`), h('div', { class: 'card stack' }, h('div', { class: 'row' }, field('Package', pkg), field('Car', size)), h('div', { class: 'row' }, field('Postcode', pc), field('Day', when), h('button', { class: 'primary', onclick: guard(look) }, 'See times')), out)))
}
async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const send = async (body) => jobPage(token, await api('/public/job/' + token, 'POST', body))
  const move = () => { const when = input('date', { type: 'date', value: j.today, min: j.today }), box = h('div'); const load = async () => { const r = await api(`/public/slots?package=${j.package_id}&size=${j.size}&postcode=${encodeURIComponent(j.postcode)}&date=${when.value}`); box.replaceChildren(h('div', { class: 'row' }, r.slots.map((s) => h('button', { onclick: guard(async () => { await send({ action: 'move', date: when.value, start: s.start }); x.close() }) }, s.time))), r.slots.length ? '' : h('p', {}, 'No times that day.')) }; when.addEventListener('change', guard(load)); const x = dialog('Pick a new time', h('div', { class: 'stack' }, field('Day', when), box)); guard(load)() }
  swap(root, h('div', { class: 'page stack' }, shine(), h('div', { class: 'card stack' }, h('p', {}, j.company), h('h1', {}, j.ref), badge(j.state, tone[j.state]), h('b', {}, `${j.package} for ${j.reg}`), h('p', {}, `${j.date} at ${j.time} · ${money(j.price, j.currency)}`), j.damage && h('p', {}, `Noted before we started: ${j.damage}`), j.canMove && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: move }, 'Change time'), h('button', { onclick: guard(async () => { if (confirm('Cancel the visit?')) await send({ action: 'cancel' }) }) }, 'Cancel')))))
}

const screens = {
  rounds: { label: 'Rounds', async render(state) {
    const d = await api('/rounds' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const go = (j) => () => { if (j.state === 'on the way') return post(`/jobs/${j.id}/next`); const x = dialog(`Set off to ${j.ref}`, form([field('Damage already on the car (seen in their photos or notes)', input('damage', { value: j.damage }))], 'On the way', async (v) => { await post(`/jobs/${j.id}/next`, v); x.close() })) }
    return [head('Rounds', when, d.date >= d.today && h('button', { onclick: guard(async () => { if (!confirm(`Stand down outside washes on ${d.date}?`)) return; const r = await post('/raincheck', { date: d.date }); toast(`${r.moved} customer(s) asked to rebook`) }) }, 'Rain check'), h('a', { href: '/?book', target: '_blank' }, 'Booking page')), d.vans.map((v) => h('section', { class: 'stack' }, h('h2', {}, `${v.name} · ${v.areas}`), h('div', { class: 'jobs' }, d.jobs.filter((j) => j.van === v.id).map((j) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${j.time}–${j.until}`), badge(j.state, tone[j.state])), h('b', {}, `${j.package_name} · ${j.reg}`), h('small', {}, `${j.address}, ${j.postcode}`), h('small', {}, `${j.name}, ${j.phone}`), j.note && h('small', {}, j.note), j.damage && badge(`damage noted: ${j.damage}`, 'warn'), h('div', { class: 'row' }, d.date === d.today && ['booked', 'on the way'].includes(j.state) && h('button', { class: 'primary', onclick: guard(go(j)) }, j.state === 'booked' ? 'Set off' : 'Done'), j.state === 'done' && !j.paid && h('button', { onclick: guard(() => post(`/jobs/${j.id}/paid`)) }, `Paid ${money(j.price, d.currency)}`), j.paid && badge('paid', 'good'))))))), d.waiting.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Waiting to rebook'), table(['Ref', 'Name', 'Phone', 'Was'], d.waiting.map((j) => tr([j.ref, j.name, j.phone, j.date])), ''))]
  } },
  setup: { label: 'Vans and prices', owner: true, async render(state) {
    const d = await api('/rounds')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Vans and prices'), table(['Van', 'Postcodes', ''], d.vans.map((v) => tr([v.name, v.areas, v.off ? badge('off road', 'bad') : ''])), 'No vans.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Van', input('name', { required: true })), field('Postcode districts', input('areas', { required: true, placeholder: 'N1, E8' })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Off road'))], 'Add or update van', (v) => post('/vans', { ...v, off: !!v.off }))), table(['Package', 'Small car', 'Minutes', 'Rain'], d.packages.map((p) => tr([p.name, money(p.price, d.currency), p.minutes, p.outside ? 'stops it' : 'carries on'])), 'No packages.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Package', input('name', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Minutes', input('minutes', { type: 'number', value: 60 })), h('label', { class: 'row' }, input('outside', { type: 'checkbox', checked: true }), 'Rain stops it'))], 'Add or update package', (v) => post('/packages', { name: v.name, price: toCents(v.price), minutes: Number(v.minutes), outside: !!v.outside })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: s.company, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Valet Curb', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('book') ? bookPage() : q.has('job') ? jobPage(q.get('job')) : app.show()))()
