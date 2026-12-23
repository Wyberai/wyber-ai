import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const plus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const scene = () => h('div', { class: 'loch', 'aria-hidden': 'true' }, h('i', { class: 'hill' }), h('i', { class: 'hill two' }), h('div', { class: 'hut' }, h('span'), h('b'), h('b'), h('b')), h('i', { class: 'water' }))
const strip = (today, taken, n) => h('div', { class: 'strip', role: 'img', 'aria-label': `${taken.filter((d) => d < plus(today, n)).length} of the next ${n} nights taken` }, Array.from({ length: n }, (_, i) => h('i', { class: taken.includes(plus(today, i)) ? 'x' : '', title: plus(today, i) })))

async function site() {
  const d = await api('/public/cabins')
  const cabin = select('cabin', d.cabins.map((c) => [c.id, `${c.name} · sleeps ${c.sleeps}`]), d.cabins[0].id)
  const arrive = input('arrive', { type: 'date', min: plus(d.today, 1), value: plus(d.today, 14), required: true })
  const leave = input('leave', { type: 'date', min: plus(d.today, 3), value: plus(d.today, 17), required: true })
  const guests = input('guests', { type: 'number', min: 1, max: 6, value: 2 })
  const dog = input('dog', { type: 'checkbox' })
  const figure = h('p', { class: 'figure', 'aria-live': 'polite' })
  const quote = async () => { try { const q = await api(`/public/quote?cabin=${cabin.value}&arrive=${arrive.value}&leave=${leave.value}&guests=${guests.value}&dog=${dog.checked ? 1 : 0}`); figure.textContent = q.free ? `${money(q.total, d.currency)} for ${q.nights} nights` : 'Taken for some of those nights'; figure.classList.toggle('no', !q.free) } catch (e) { figure.textContent = e.message; figure.classList.add('no') } }
  for (const c of [cabin, arrive, leave, guests, dog]) c.addEventListener('change', quote)
  quote()
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'hero' }, h('div', {}, h('p', { class: 'eyebrow' }, d.site), h('h1', {}, 'A week where the phone gives up'), h('p', {}, 'Eight wood heated cabins above the loch, each out of sight of the next, with dry logs stacked by the door.'), h('a', { class: 'cta', href: '#book' }, 'Check dates')), scene()),
    h('section', { id: 'cabins' }, h('h2', {}, 'The cabins'), h('div', { class: 'flips' }, d.cabins.map((c, i) => h('button', { class: 'card flip', style: `--i:${i}`, onclick: () => { cabin.value = c.id; quote(); document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('em', {}, String(i + 1).padStart(2, '0')), h('strong', {}, c.name), h('span', {}, c.note), h('small', {}, `Sleeps ${c.sleeps}${c.dogs ? ' · dogs welcome' : ''} · from ${money(c.nightly, d.currency)} a night`), strip(d.today, c.taken, 28))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a cabin', 'Send your dates', 'Collect the key from the box'].map((s) => h('li', {}, s)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Check dates'), form([field('Cabin', cabin), h('div', { class: 'row two' }, field('Arrive', arrive), field('Leave', leave)), field('Guests', guests), h('label', { class: 'row' }, dog, 'Bringing a dog'), figure, field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Hold these nights', async (v) => { const r = await api('/public/stays', 'POST', { ...v, dog: !!v.dog }); location.href = `/?stay=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Keeper sign-in')),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#cabins' }, 'Cabins'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Dates'))))
}

async function stayPage(token) {
  const s = await api('/public/stay/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.site), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, s.cabin), badge(s.state, s.state === 'booked' ? 'good' : s.state === 'held' ? 'warn' : 'bad')), h('p', {}, `${s.arrive} to ${s.leave} · ${s.guests} guest(s)${s.dog ? ' and a dog' : ''}`), h('p', { class: 'figure' }, money(s.total, s.currency)), s.state === 'held' && h('p', { class: 'muted' }, 'Held for three days while we arrange payment.'), s.directions && h('p', {}, s.directions), s.key ? h('p', { class: 'key' }, `Key box: ${s.key}`) : s.state === 'booked' && h('p', { class: 'muted' }, 'The key box code appears here the day before you arrive.')), h('a', { href: '/' }, 'Back to the cabins')))
}

const admin = () => shell({ root, appName: 'Pinefall Cabins', screens: {
  stays: { label: 'Stays', async render(state) {
    const d = await api('/bookings')
    const act = (s, what) => guard(async () => { if (what === 'cancel' && !confirm('Cancel this?')) return; await api(`/stays/${s.id}`, 'POST', { what }); await state.show() })
    return [head('Stays'), d.stays.map((s) => h('div', { class: 'card row between' }, h('span', {}, `${s.arrive} to ${s.leave} · ${s.cabin_name} · ${s.name}${s.dog ? ' · dog' : ''}${s.total ? ` · ${money(s.total, d.currency)}` : ''}`), h('span', { class: 'row' }, badge(s.state, s.state === 'booked' ? 'good' : 'warn'), s.state === 'held' && h('button', { class: 'primary', onclick: act(s, 'confirm') }, 'Paid, confirm'), h('button', { class: 'ghost', onclick: act(s, 'cancel') }, 'Cancel')))), !d.stays.length && h('p', { class: 'muted' }, 'No stays coming.')]
  } },
  calendar: { label: 'Calendar', async render(state) {
    const d = await api('/bookings')
    return [head('Next four weeks'), h('div', { class: 'card stack' }, d.cabins.map((c) => h('div', {}, h('small', {}, c.name), strip(d.today, c.taken, 28)))), h('div', { class: 'card' }, h('h2', {}, 'Block out nights'), form([field('Cabin', select('cabin', d.cabins.map((c) => [c.id, c.name]))), field('From', input('arrive', { type: 'date', required: true })), field('To', input('leave', { type: 'date', required: true })), field('Why', input('why'))], 'Block', async (v) => { await api('/block', 'POST', v); await state.show() }))]
  } },
  rounds: { label: 'Changeover', async render(state) {
    const d = await api('/bookings')
    return [head('Changeover'), d.rounds.map((r) => h('div', { class: 'card row between' }, h('span', {}, `${r.date} · ${r.name}${r.sameDay ? ' · next guests arrive same day' : ''}`), r.done ? badge(`done by ${r.done}`, 'good') : h('button', { class: 'primary', onclick: guard(async () => { await api('/turnovers', 'POST', { cabin: r.cabin, date: r.date }); await state.show() }) }, 'Done'))), !d.rounds.length && h('p', { class: 'muted' }, 'No cabins turning over today or tomorrow.')]
  } },
  cabins: { label: 'Cabins', owner: true, async render(state) {
    const d = await api('/bookings')
    return [head('Cabins'), d.cabins.map((c) => h('div', { class: 'card' }, h('h2', {}, c.name), form([field('Nightly price', input('nightly', { type: 'number', step: '0.01', value: c.nightly / 100 })), field('Description', input('note', { value: c.note })), field('Key box code', input('key_code', { value: c.key_code }))], 'Save', async (v) => { await api(`/cabins/${c.id}`, 'POST', { ...v, nightly: toCents(v.nightly) }); await state.show() })))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('stay')) guard(() => stayPage(q.get('stay')))()
else guard(site)()
