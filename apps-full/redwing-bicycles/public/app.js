import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const wheel = () => h('div', { class: 'wheel', 'aria-hidden': 'true' }, Array.from({ length: 12 }, (_, i) => h('i', { style: `--i:${i}` })), h('b'))

async function site() {
  const s = await api('/public/shop')
  const service = select('service', s.services.map((x) => [x.id, x.name])), date = h('select', { name: 'date', 'aria-label': 'Day', required: true })
  const load = () => date.replaceChildren(...s.services.find((x) => x.id === service.value).days.map((d) => h('option', { value: d }, day(d))))
  service.addEventListener('change', load); load()
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.shop), h('nav', {}, h('a', { href: '#jobs' }, 'Jobs'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))),
    h('section', { class: 'mosaic' }, h('div', { class: 'tile words' }, h('h1', {}, 'Fixed by the person who answers the phone'), h('p', {}, 'A two stand workshop that texts before doing anything that costs more than you expected.'), h('a', { class: 'cta', href: '#book' }, 'Book it in')), h('div', { class: 'tile' }, wheel()), h('div', { class: 'tile ink' }, h('b', {}, '2'), h('span', {}, 'stands')), h('div', { class: 'tile' }, h('b', {}, s.phone), h('span', {}, 'Tuesday to Saturday'))),
    h('section', { id: 'jobs' }, h('h2', {}, 'Jobs and prices'), h('div', { class: 'grid' }, s.services.map((x) => h('button', { class: 'job', onclick: () => { service.value = x.id; load(); document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, x.name), h('span', {}, `about ${x.minutes} min`), h('b', {}, money(x.price, s.currency)))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Book a day', 'Drop it off', 'Ride home the same evening'].map((x) => h('li', {}, x)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book it in'), form([field('Job', service), field('Day', date), field('Make and colour', input('bike', { required: true })), field('Kind', select('kind', s.kinds.map((x) => [x, x]))), field('What is it doing?', input('fault', { maxlength: 600 })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book it in', async (v) => { const r = await api('/public/jobs', 'POST', v); location.href = `/?bike=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Workshop sign-in'))))
}

async function bikePage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const post = async (body) => bikePage(token, await api('/public/job/' + token, 'POST', body))
  const label = { booked: 'booked in', in: 'on the stand', ready: 'ready to collect', collected: 'collected', cancelled: 'cancelled' }[j.state]
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, j.shop), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, j.bike), badge(label, j.state === 'ready' ? 'good' : j.state === 'cancelled' ? 'bad' : 'warn')), h('p', {}, `${j.service} · ${day(j.date)}`), h('div', { class: 'row between' }, h('span', {}, 'Quoted'), h('span', {}, money(j.quote, j.currency))), j.extras.map((e) => h('div', { class: 'extra' }, h('div', { class: 'row between' }, h('span', {}, e.what), h('span', {}, money(e.price, j.currency))), e.answer === 'asked' && j.state === 'in' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post({ what: 'yes', extra: e.id })) }, 'Yes, do it'), h('button', { onclick: guard(() => post({ what: 'no', extra: e.id })) }, 'No, leave it')) : badge(e.answer === 'yes' ? 'agreed' : e.answer === 'no' ? 'left' : 'not answered', e.answer === 'yes' ? 'good' : ''))), h('div', { class: 'row between' }, h('strong', {}, 'To pay'), h('strong', {}, money(j.total, j.currency))), j.state === 'booked' && j.date > j.today && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel the booking?')) await post({ what: 'cancel' }) }) }, 'Cancel booking')), h('p', { class: 'muted' }, `Or ring ${j.phone}.`)))
}

const admin = () => shell({ root, appName: 'Redwing Bicycles', screens: {
  bench: { label: 'Bench', async render(state) {
    const d = await api('/bench')
    const post = async (j, body) => { await api(`/jobs/${j.id}`, 'POST', body); await state.show() }
    const NEXT = { booked: ['in', 'Arrived'], in: ['ready', 'Ready'], ready: ['collected', 'Collected and paid'] }
    return [head('Bench'), d.jobs.map((j) => h('details', { class: 'card stack', open: state.open === j.id, ontoggle: (e) => { if (e.target.open) state.open = j.id } }, h('summary', {}, `${day(j.date)} · ${j.bike} · ${j.service} · ${j.name} `, badge(j.waiting ? 'waiting for yes' : j.state, j.waiting ? 'bad' : j.state === 'ready' ? 'good' : 'warn')), j.fault && h('p', {}, j.fault), h('p', { class: 'muted' }, `${j.kind} · ${j.phone} · ${money(j.total, d.currency)}`), j.extras.map((e) => h('p', {}, `${e.what} ${money(e.price, d.currency)}: ${e.answer}`)),
      j.state === 'in' && form([h('div', { class: 'row' }, field('Extra work', input('work', { required: true })), field('Price', input('price', { type: 'number', step: '0.01', required: true })))], 'Ask them', (v) => post(j, { what: 'extra', work: v.work, price: toCents(v.price) })),
      h('div', { class: 'row' }, NEXT[j.state] && h('button', { class: 'primary', disabled: j.waiting || (j.state === 'booked' && j.date > d.today), onclick: guard(() => post(j, { what: NEXT[j.state][0] })) }, NEXT[j.state][1]), j.state === 'booked' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this job?')) await post(j, { what: 'cancel' }) }) }, 'Cancel')))), !d.jobs.length && h('p', { class: 'muted' }, 'Nothing booked.')]
  } },
  prices: { label: 'Prices', owner: true, async render(state) { const d = await api('/bench'); return [head('Prices'), h('p', {}, `Collected so far: ${money(d.taken, d.currency)}`), d.services.map((s) => h('details', { class: 'card' }, h('summary', {}, `${s.name} · ${money(s.price, d.currency)} · ${s.minutes} min`), form([field('Price', input('price', { type: 'number', step: '0.01', value: s.price / 100 })), field('Minutes', input('minutes', { type: 'number', value: s.minutes }))], 'Save', async (v) => { await api(`/services/${s.id}`, 'POST', { price: toCents(v.price), minutes: v.minutes }); await state.show() })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('bike')) guard(() => bikePage(q.get('bike')))()
else guard(site)()
