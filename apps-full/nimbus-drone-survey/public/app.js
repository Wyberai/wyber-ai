import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const drone = () => { const d = h('div', { class: 'sky', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 260 220"><path class="roof" d="M30 190L130 120L230 190V215H30Z"/><path class="beam" d="M130 80L80 170H180Z"/><g class="craft"><path d="M70 62H190M130 62V78"/><ellipse class="rotor" cx="70" cy="52" rx="34" ry="5"/><ellipse class="rotor" cx="190" cy="52" rx="34" ry="5"/><rect x="108" y="58" width="44" height="24" rx="8"/><circle cx="130" cy="84" r="8"/></g></svg>'; return d }
const shotView = (s) => h('figure', { class: 'shot' }, h('div', { class: 'frame' }, h('img', { src: s.image, alt: s.label }), s.x !== null && h('i', { class: 'mark', style: `left:${s.x}%;top:${s.y}%` })), h('figcaption', {}, h('strong', {}, s.label), s.finding && h('span', {}, ` · ${s.finding}`)))

async function site() {
  const s = await api('/public/company')
  const jobs = Object.keys(s.jobs)
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.company), h('a', { href: '#jobs' }, 'Jobs'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book')),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Roof views without scaffolding'), h('p', {}, 'Licensed pilots who check the airspace first and send labelled images your roofer can use.'), h('a', { class: 'cta', href: '#book' }, 'Book a flight')), drone()),
      h('section', { id: 'jobs' }, h('h2', {}, 'Jobs we fly'), h('div', { class: 'marquee' }, h('ul', {}, [...jobs, ...jobs].map((j, i) => h('li', { 'aria-hidden': String(i >= jobs.length) }, h('strong', {}, j), h('span', {}, money(s.jobs[j], s.currency))))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Share the address', 'Flight check', 'Images within a day'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Share the address'), form([field('Job', select('job', jobs.map((j) => [j, `${j}, ${money(s.jobs[j], s.currency)}`]))), field('Address with postcode', input('address', { required: true })), field('What should we look at?', h('textarea', { name: 'look', rows: 3, required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Request the flight', async (v) => { const r = await api('/public/flights', 'POST', v); location.href = `/?flight=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Pilot sign-in')))))
}

async function flightPage(token) {
  const f = await api('/public/flight/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, f.company), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${f.ref} · ${f.job}`), badge({ asked: 'checking airspace', checked: 'airspace checked', grounded: 'cannot fly', booked: 'scheduled', flown: 'processing', delivered: 'ready', cancelled: 'cancelled' }[f.state], ['grounded', 'cancelled'].includes(f.state) ? 'bad' : 'good')), h('p', {}, f.address), h('p', { class: 'figure' }, money(f.price, f.currency)), f.airspace && h('p', {}, f.airspace), f.date && h('p', {}, `Flight ${day(f.date)}`)),
    f.state === 'delivered' && [h('div', { class: 'card' }, h('h2', {}, 'What we found'), h('p', {}, f.summary), h('p', { class: 'muted' }, `Flown by ${f.pilot} · wind ${f.wind} mph · ${f.minutes} minutes · operator ${f.operator}`), h('button', { onclick: () => print() }, 'Print for your roofer')), f.shots.map(shotView)], h('p', { class: 'muted' }, `Ring ${f.phone}`)))
}

// Shrinks a photo to fit the store limit before it is sent.
const shrink = (file) => new Promise((done, fail) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 1000 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); let out = c.toDataURL('image/jpeg', .72); for (let q = .6; out.length > 180000 && q > .25; q -= .1) out = c.toDataURL('image/jpeg', q); done(out) }; img.onerror = () => fail(new Error('Not a picture')); img.src = URL.createObjectURL(file) })

function card(f, state, d) {
  const post = async (body) => { await api(`/flights/${f.id}`, 'POST', body); await state.show() }
  const file = input('file', { type: 'file', accept: 'image/png,image/jpeg,image/webp', required: true })
  return h('details', { class: 'card', open: state.open === f.id, ontoggle: (e) => { if (e.target.open) state.open = f.id } }, h('summary', {}, `${f.ref} · ${f.address} · ${f.job} `, badge(f.state, f.state === 'delivered' ? 'good' : 'warn'), f.overdue ? badge('images overdue', 'bad') : null), h('p', { class: 'muted' }, `${f.name} · ${f.phone} · ${f.email} · ${money(f.price, d.currency)}${f.airspace ? ` · ${f.airspace}` : ''}${f.date ? ` · ${day(f.date)}` : ''}`), h('p', {}, f.look),
    ['asked', 'checked', 'grounded'].includes(f.state) && form([h('div', { class: 'row' }, field('Airspace', select('airspace', d.zones.map((z) => [z, z]), f.airspace || d.zones[0])), field('Permission reference', input('permission', { value: f.permission })))], 'Record check', (v) => post({ what: 'airspace', ...v })),
    ['checked', 'booked'].includes(f.state) && form([field('Flight date', input('date', { type: 'date', min: d.today, value: f.date ?? d.today }))], 'Schedule', (v) => post({ what: 'schedule', ...v })),
    f.state === 'booked' && f.date <= d.today && form([h('div', { class: 'row' }, field(`Wind mph (limit ${d.maxWind})`, input('wind', { type: 'number', required: true })), field('Minutes flown', input('minutes', { type: 'number', required: true }))), h('label', { class: 'row' }, input('people', { type: 'checkbox' }), 'People and traffic are clear')], 'Log flight', (v) => post({ what: 'fly', ...v, people: !!v.people })),
    f.shots.map((s) => h('div', {}, shotView(s), f.state === 'flown' && h('button', { class: 'ghost', 'aria-label': `Remove ${s.label}`, onclick: guard(() => post({ what: 'unshot', shot: s.id })) }, 'Remove'))),
    f.state === 'flown' && [form([field('Picture', file), field('Label', input('label', { required: true })), field('Finding', input('finding')), h('div', { class: 'row' }, field('Mark across %', input('x', { type: 'number', min: 0, max: 100 })), field('Mark down %', input('y', { type: 'number', min: 0, max: 100 })))], 'Add picture', async (v) => post({ what: 'shot', label: v.label, finding: v.finding, x: v.x, y: v.y, image: await shrink(file.files[0]) })), form([field('Summary for the client', h('textarea', { name: 'summary', rows: 3, required: true }))], 'Deliver', (v) => post({ what: 'deliver', ...v }))],
    f.state !== 'delivered' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this flight?')) await post({ what: 'cancel' }) }) }, 'Cancel flight'))
}

const admin = () => shell({ root, appName: 'Nimbus Drone Survey', screens: {
  flights: { label: 'Flights', async render(state) { const d = await api('/hangar'); return [head('Flights'), d.flights.map((f) => card(f, state, d)), !d.flights.length && h('p', { class: 'muted' }, 'No flights yet.')] } },
  log: { label: 'Flight log', async render() { const d = await api('/hangar'); const list = d.flights.filter((f) => f.wind !== null); return [head('Flight log'), list.map((f) => h('div', { class: 'card row between' }, `${day(f.date)} · ${f.ref} · ${f.pilot} · ${f.minutes} min`, badge(`${f.wind} mph`))), !list.length && h('p', { class: 'muted' }, 'No flights logged.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('flight')) guard(() => flightPage(q.get('flight')))()
else guard(site)()
