import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const hills = () => { const d = h('div', { class: 'hills', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 300 220"><path class="far" d="M0 180L70 80L120 140L190 50L300 180V220H0Z"/><path class="near" d="M0 220L90 120L150 180L220 110L300 200V220Z"/><path class="route" d="M20 215C70 200 90 140 130 150S175 120 190 52"/><g class="cairn"><ellipse cx="190" cy="50" rx="10" ry="4"/><ellipse cx="190" cy="43" rx="7" ry="3.5"/><ellipse cx="190" cy="37" rx="4" ry="3"/></g></svg>'; return d }

async function site() {
  const s = await api('/public/company')
  const out = h('div', { 'aria-live': 'polite' })
  const open = (d) => { swap(out, h('div', { class: 'card stack' }, h('h3', {}, `${d.trip}, ${day(d.date)} with ${d.leader}`), h('p', {}, `${money(d.price, s.currency)} · ages ${d.minAge}+`), form([field('Walker name', input('name', { required: true })), field('Age', input('age', { type: 'number', min: 1, max: 100, required: true })), h('label', { class: 'row' }, input('adult', { type: 'checkbox' }), 'For under 18s: I am the parent or guardian and will come'), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Emergency contact and number', input('contact', { required: true })), field('Medical details, or write none (only your leader sees this)', input('medical', { required: true }))], 'Book the day', async (v) => { const r = await api('/public/walkers', 'POST', { ...v, adult: !!v.adult, day: d.id }); location.href = `/?walk=${r.token}` }))); out.scrollIntoView({ block: 'nearest' }) }
  const names = s.trips.map((t) => t.name)
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.company), h('a', { href: '#trips' }, 'Trips'), h('a', { href: '#dates' }, 'Dates'), h('a', { href: '#how' }, 'How')),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'The mountain, with someone who knows it'), h('p', {}, 'Qualified leaders with small groups who treat turning round as part of a good day.'), h('a', { class: 'cta', href: '#dates' }, 'Book a guide')), hills()),
      h('section', { id: 'trips' }, h('h2', {}, 'Trips'), h('div', { class: 'marquee' }, h('ul', {}, [...names, ...names].map((n, i) => { const t = s.trips.find((x) => x.name === n); return h('li', { 'aria-hidden': String(i >= names.length) }, h('strong', {}, n), h('span', {}, `${money(t.price, s.currency)} · up to ${t.ratio}`)) })))),
      h('section', { id: 'dates' }, h('h2', {}, 'Pick a day'), s.days.length ? h('ul', { class: 'dates' }, s.days.map((d) => h('li', { class: 'card' }, h('span', {}, h('strong', {}, day(d.date)), ` ${d.trip} · ${d.leader}`), d.left > 0 ? h('button', { onclick: () => open(d) }, `Book (${d.left} left)`) : badge('full', 'warn')))) : h('p', {}, 'New dates soon.'), out),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Pick a day', 'Kit list and forecast', 'Turn back when we should'].map((x) => h('li', {}, x)))),
      h('footer', {}, `Ring ${s.phone} · `, h('a', { href: '/?admin' }, 'Leader sign-in')))))
}

async function walkPage(token, given) {
  const w = given ?? await api('/public/walk/' + token)
  const post = async (body) => walkPage(token, await api('/public/walk/' + token, 'POST', body))
  const open = w.state === 'booked' && w.dayState === 'open'
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, w.company), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, w.trip), badge(w.state === 'cancelled' ? 'you cancelled' : w.call || (w.dayState === 'done' ? 'done' : 'booked'), w.state === 'cancelled' || w.dayState === 'cancelled' ? 'bad' : 'good')), h('p', {}, `${day(w.date)} with ${w.leader} · ${w.meet}`), h('p', { class: 'figure' }, money(w.price, w.currency)), h('p', { class: 'muted' }, w.paid ? 'Paid' : 'Please pay before the day'), w.canCancel && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel your place?')) await post({ what: 'cancel' }) }) }, 'Cancel my place')),
    h('div', { class: 'card' }, h('h2', {}, 'Forecast'), w.forecast ? [h('p', {}, w.forecast), h('p', { class: 'muted' }, `Summit wind about ${w.wind} mph`)] : h('p', { class: 'muted' }, 'Your leader posts it within two days of the walk.'), w.turned && h('p', {}, `From the day: ${w.turned}`)),
    h('div', { class: 'card' }, h('h2', {}, `Kit ${w.have.length} of ${w.kit.length}`), w.kit.map((k) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: w.have.includes(k), disabled: !open, onchange: guard((e) => post({ what: 'kit', have: e.target.checked ? [...w.have, k] : w.have.filter((x) => x !== k) })) }), k))), h('p', { class: 'muted' }, `Ring ${w.phone}`)))
}

const admin = () => shell({ root, appName: 'Cairn Outdoor Guides', screens: {
  days: { label: 'Days', async render(state) {
    const d = await api('/hut')
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Days'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Trip', select('trip', d.trips.map((t) => [t, t]))), field('Date', input('date', { type: 'date', required: true })), field('Leader', select('leader', d.leaders.map((n) => [n, n]), d.me)))], 'Add day', (v) => post('/days', v))),
      d.days.filter((x) => x.state === 'open').map((x) => h('details', { class: 'card', open: state.open === x.id, ontoggle: (e) => { if (e.target.open) state.open = x.id } }, h('summary', {}, `${day(x.date)} · ${x.trip} · ${x.leader} `, badge(`${x.party.length} of ${x.ratio}`, 'good'), x.call_ ? badge(x.call_, 'good') : x.date <= d.today ? badge('no call yet', 'bad') : null),
        x.party.map((w) => h('div', { class: 'walker' }, h('div', { class: 'row between' }, h('strong', {}, `${w.name}, ${w.age}`), w.paid ? badge('paid', 'good') : h('button', { onclick: guard(() => post(`/walkers/${w.id}/paid`, {})) }, `Paid: ${w.name}`)), h('p', { class: 'muted' }, `${w.phone} · in emergency: ${w.contact}`), h('p', {}, `Medical: ${w.medical}`), w.missing.length ? h('p', { class: 'muted' }, `Not ticked: ${w.missing.join(', ')}`) : null)),
        form([h('div', { class: 'row' }, field('Call', select('call', d.calls.map((c) => [c, c]), x.call_ || d.calls[0])), field('Summit wind mph', input('wind', { type: 'number', min: 0, value: x.wind ?? '', required: true }))), field('Forecast for the group', h('textarea', { name: 'forecast', rows: 2, required: true }, x.forecast))], 'Send call', (v) => post(`/days/${x.id}`, { what: 'call', ...v })),
        x.date <= d.today && x.call_ ? form([field('Did you turn back, or anything to record?', input('turned'))], 'Finish day', (v) => post(`/days/${x.id}`, { what: 'finish', ...v })) : null)), !d.days.some((x) => x.state === 'open') && h('p', { class: 'muted' }, 'No days planned.')]
  } },
  log: { label: 'Day log', async render() { const d = await api('/hut'); const list = d.days.filter((x) => x.state !== 'open'); return [head('Day log'), list.map((x) => h('div', { class: 'card' }, h('strong', {}, `${day(x.date)} · ${x.trip} · ${x.leader}`), h('p', {}, `${x.call_} · wind ${x.wind} mph`), x.turned && h('p', {}, x.turned))), !list.length && h('p', { class: 'muted' }, 'Nothing logged yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('walk')) guard(() => walkPage(q.get('walk')))()
else guard(site)()
