import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { available: 'good', 'few slots': 'warn', full: 'bad', away: 'bad', booked: 'warn', out: 'warn', home: 'good' }
const park = () => h('div', { class: 'park' }, h('span', { class: 'walker' }, '🚶'), h('span', { class: 'dog' }, '🐕'), h('span', { class: 'ball' }, '🎾'), h('i'), h('i'), h('i'))

async function walkersPage() {
  const d = await api('/public/walkers')
  swap(root, h('div', { class: 'page stack' }, park(), h('h1', {}, d.circle), h('p', {}, 'Walkers your dog already likes: every dog starts with a meet-and-greet.'), h('div', { class: 'walkers' }, d.walkers.map((w) => h('article', { class: 'card stack' }, h('h2', {}, w.name), h('p', {}, w.about), h('small', {}, `${w.slots.join(', ')} · up to ${w.max_dogs} dogs`), h('b', {}, `${money(w.price, d.currency)} a walk`), badge(w.stage, tone[w.stage])))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true }))), field('Address', input('address', { required: true }))], 'Introduce your dog', async (v) => { const r = await api('/public/register', 'POST', v); location.search = '?me=' + r.token }))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const dog = (k) => () => { const x = dialog(k ? k.name : 'Your dog', form([h('div', { class: 'row' }, field('Name', input('name', { required: true, value: k?.name ?? '' })), field('Breed', input('breed', { required: true, value: k?.breed ?? '' })), field('Vaccinated until', input('vaccinated_until', { type: 'date', required: true, value: k?.vaccinated_until ?? '' }))), field('Food, medicine, habits, fears', input('care', { required: true, value: k?.care ?? '' })), field('Vet name and phone', input('vet', { required: true, value: k?.vet ?? '' })), h('label', { class: 'row' }, input('off_lead', { type: 'checkbox', checked: !!k?.off_lead }), 'May go off the lead')], 'Save', async (v) => { await send({ action: 'dog', ...v, off_lead: !!v.off_lead }); x.close() })) }
  const book = (w) => () => { const met = d.dogs.filter((k) => k.met); if (!met.length) return toast('We meet your dog first. We will ring you.', 'bad'); const who = select('dog', met.map((k) => [k.id, k.name]), met[0].id), when = select('when', w.open.map((s) => [`${s.date}|${s.slot}`, `${s.date} ${s.slot} (${s.left} left)`]), ''); const x = dialog(`Walk with ${w.name}`, form([field('Dog', who), field('When', when)], 'Book', async () => { const [date, slot] = when.value.split('|'); await send({ action: 'book', dog: who.value, walker: w.id, date, slot }); x.close(); toast('Booked') })) }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.circle), h('h1', {}, d.name), h('div', { class: 'row' }, d.dogs.map((k) => h('button', { onclick: dog(k) }, `${k.name}${k.met ? '' : ' (meet first)'}`)), h('button', { onclick: dog(null) }, 'Add dog')), table(['Day', 'Time', 'Dog', 'Walker', 'State', 'Note', ''], d.walks.map((w) => tr([w.date, w.slot, w.dog, w.walker, badge(w.state, tone[w.state]), w.note, w.state === 'booked' ? h('button', { onclick: guard(() => send({ action: 'cancel', walk: w.id })) }, 'Cancel') : w.paid ? 'paid' : money(w.price, d.currency)])), 'No walks yet.'), h('div', { class: 'walkers' }, d.walkers.filter((w) => w.open.length).map((w) => h('button', { class: 'card', onclick: book(w) }, `Book ${w.name}, ${money(w.price, d.currency)}`)))))
}

const screens = {
  round: { label: 'Round', async render(state) {
    const d = await api('/round' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const step = async (w, body = {}) => { await api(`/walks/${w.id}/step`, 'POST', body); await state.show() }
    const home = (w) => () => { const x = dialog(`${w.dog_name} is home`, form([field('How did it go?', input('note', { required: true }))], 'Send to owner', async (v) => { await step(w, v); x.close() })) }
    const groups = [...new Set(d.walks.map((w) => `${w.slot} with ${w.walker_name}`))]
    return [head('Round', when, h('a', { href: '/?walkers', target: '_blank' }, 'Public page')), groups.map((g) => h('section', { class: 'stack' }, h('h2', {}, g), h('div', { class: 'walkers' }, d.walks.filter((w) => `${w.slot} with ${w.walker_name}` === g).map((w) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, w.dog_name), h('small', {}, w.breed), badge(w.state, tone[w.state]), badge(w.off_lead ? 'off lead ok' : 'lead on', w.off_lead ? 'good' : 'bad')), h('small', {}, w.care), h('small', {}, `${w.owner_name}, ${w.phone}, ${w.address}`), h('small', {}, `Vet: ${w.vet}`), w.date === d.today && w.state === 'booked' && h('button', { class: 'primary', onclick: guard(() => step(w)) }, 'Picked up'), w.date === d.today && w.state === 'out' && h('button', { class: 'primary', onclick: home(w) }, 'Home'), w.note && h('small', {}, w.note)))))), !d.walks.length && h('p', { class: 'muted' }, 'No walks on this day.')]
  } },
  dogs: { label: 'Dogs', async render(state) {
    const d = await api('/round')
    const boss = state.me.role === 'owner'
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    return [head('Dogs'), table(['Dog', 'Breed', 'Owner', 'Vaccinated to', 'Met'], d.dogs.map((k) => tr([k.name, k.breed, `${k.owner_name}, ${k.phone}`, k.vaccinated_until, k.met ?? h('button', { class: 'primary', onclick: guard(() => post(`/dogs/${k.id}/met`)) }, 'We have met')])), 'No dogs yet.'), h('h2', {}, 'Do not walk together'), table(['Dogs', 'Why'], d.clashes.map((c) => tr([`${c.a_name} and ${c.b_name}`, c.why])), 'None noted.'), d.dogs.length > 1 && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Dog', select('a', d.dogs.map((k) => [k.id, k.name]), d.dogs[0].id)), field('And', select('b', d.dogs.map((k) => [k.id, k.name]), d.dogs[1].id)), field('Why', input('why', { required: true })))], 'Keep apart', (v) => post('/clashes', v))), h('h2', {}, 'Owing'), table(['Owner', 'Walks', 'Total', ''], d.owing.map((o) => tr([o.name, o.walks, money(o.total, d.currency), h('button', { onclick: guard(() => post(`/owners/${o.id}/paid`)) }, 'Received')])), 'Nothing owing.'), boss && h('h2', {}, 'Walkers'), boss && table(['Walker', 'Times', 'Days', 'Dogs', 'State'], d.walkers.map((w) => tr([w.name, w.slots, w.days, w.max_dogs, badge(w.stage, tone[w.stage])])), ''), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Walker', input('name', { required: true })), field('Times', input('slots', { value: '09:00, 12:30, 16:00' })), field('Days (1 Mon)', input('days', { value: '1,2,3,4,5' }))), h('div', { class: 'row' }, field('Dogs a walk', input('max_dogs', { type: 'number', value: 4 })), field('Price', input('price', { type: 'number', step: '0.01', value: 15 })), field('Away until', input('away_until', { type: 'date' }))), field('About', input('about', { required: true }))], 'Add or update walker', async (v) => { await post('/walkers', { ...v, max_dogs: Number(v.max_dogs), price: toCents(v.price) }) }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Circle'), form([field('Name', input('circle', { value: s.circle, required: true })), h('div', { class: 'row' }, field('Hours notice to cancel', input('notice', { type: 'number', value: s.notice })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Dogwalk Circle', screens, load: async () => { const s = await api('/settings'); return { title: s.circle, ...s } } })
guard(() => (q.has('walkers') ? walkersPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
