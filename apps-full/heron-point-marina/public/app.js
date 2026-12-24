import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const harbour = () => h('div', { class: 'harbour', 'aria-hidden': 'true' }, h('u'), [0, 1, 2].map((i) => h('i', { style: `--i:${i}` })), h('b'))

async function site() {
  const s = await api('/public/marina')
  const work = ['Annual berth', 'Summer berth', 'Visitor night', 'Winter storage', 'Lift and wash', 'Hull repair', 'Engine service', 'Mooring check']
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.marina), h('a', { href: '#yard' }, 'Yard'), h('a', { href: '#how' }, 'How'), h('a', { href: '#ask' }, 'Berth'), h('span', {}, `VHF ${s.vhf}`)),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'A berth with someone watching'), h('p', {}, 'A small marina with a night watch, a crane, and a harbour master who knows every boat.'), h('a', { class: 'cta', href: '#ask' }, 'Enquire about a berth')), harbour()),
      h('section', { id: 'yard' }, h('h2', {}, 'Berths and yard'), h('div', { class: 'marquee' }, h('div', {}, work.concat(work).map((w, i) => h('span', { 'aria-hidden': String(i >= work.length) }, w))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us about the boat', 'We offer a berth', 'Fuel and water on the pontoon'].map((x) => h('li', {}, x)))),
      h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Tell us about the boat'), form([field('Berth', select('term', s.terms.map((t) => [t, t]))), field('Boat name', input('boat', { required: true })), h('div', { class: 'row' }, field('Length in metres', input('length', { type: 'number', step: '0.1', required: true })), field('Draught in metres', input('draught', { type: 'number', step: '0.1', required: true }))), field('Your name', input('owner', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send', async (v) => { const r = await api('/public/boats', 'POST', v); location.href = `/?boat=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Harbour office sign-in')))))
}

async function boatPage(token, given) {
  const b = given ?? await api('/public/boat/' + token)
  const post = async (body) => boatPage(token, await api('/public/boat/' + token, 'POST', body))
  const has = ['accepted', 'here'].includes(b.state)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, b.marina), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, b.boat), badge({ asked: 'enquiry', offered: 'offer waiting', accepted: 'berth yours', here: 'in the marina', lapsed: 'offer lapsed', gone: 'left' }[b.state], has ? 'good' : 'warn')), h('p', {}, `${b.term}${b.berth ? ` · berth ${b.berth}` : ''}${b.fee ? ` · ${money(b.fee, b.currency)}${b.paid ? ' paid' : ''}` : ''}`), b.state === 'offered' && h('p', {}, `Held until ${day(b.expires)}.`), b.state === 'offered' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Take this berth?')) await post({ what: 'accept' }) }) }, 'Accept the berth')),
    b.state !== 'gone' && h('div', { class: 'card' }, h('h2', {}, 'Insurance'), h('p', {}, b.insured ? `On file until ${day(b.insured)}` : 'Needed before you arrive.'), form([field('Policy valid until', input('until', { type: 'date', min: b.today, required: true }))], 'Save', (v) => post({ what: 'insurance', ...v }))),
    has && h('div', { class: 'card stack' }, h('h2', {}, 'Crane and yard'), b.lifts.map((l) => h('div', { class: 'row between' }, `${day(l.date)} ${l.time} · ${l.job}`, l.done ? badge('done', 'good') : h('button', { class: 'ghost', onclick: guard(() => post({ what: 'unlift', lift: l.id })) }, 'Cancel'))), form([field('Job', select('job', b.jobs.map((j) => [j, j]))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', min: b.today, required: true })), field('Time', select('time', b.times.map((t) => [t, t]))))], 'Book the crane', (v) => post({ what: 'lift', ...v }))),
    b.seen.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'From the watch'), b.seen.map((w) => h('p', {}, `${new Date(w.at).toLocaleString()} · ${w.note}`))), h('p', { class: 'muted' }, `VHF channel ${b.vhf} or ${b.phone}.`)))
}

function card(b, state, d) {
  const post = async (body) => { await api(`/boats/${b.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === b.id, ontoggle: (e) => { if (e.target.open) state.open = b.id } }, h('summary', {}, `${b.boat} · ${b.length} m, draws ${b.draught} m `, badge(b.berth ? `${b.state} ${b.berth}` : b.state, b.state === 'here' ? 'good' : 'warn'), b.state === 'here' && !b.insuredNow ? badge('insurance lapsed', 'bad') : null), h('p', { class: 'muted' }, `${b.owner} · ${b.phone} · ${b.email} · ${b.term}`), h('p', {}, b.insured ? `Insured to ${b.insured}` : 'No insurance on file'),
    ['asked', 'lapsed'].includes(b.state) && (b.fits.length ? form([h('div', { class: 'row' }, field('Berth', select('berth', b.fits.map((c) => [c, c]))), field('Fee', input('fee', { type: 'number', required: true })))], 'Offer', (v) => post({ what: 'offer', berth: v.berth, fee: toCents(v.fee) })) : h('p', { class: 'error' }, 'No free berth fits this boat.')),
    form([field('Insurance seen, valid until', input('until', { type: 'date', required: true }))], 'Record insurance', (v) => post({ what: 'insurance', ...v })),
    h('div', { class: 'row' }, b.state === 'accepted' && h('button', { onclick: guard(() => post({ what: 'arrive' })) }, 'Arrived'), ['accepted', 'here'].includes(b.state) && !b.paid && h('button', { onclick: guard(() => post({ what: 'paid' })) }, `Paid ${money(b.fee, d.currency)}`), b.berth && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`${b.boat} is leaving?`)) await post({ what: 'leave' }) }) }, 'Leaving')))
}

const admin = () => shell({ root, appName: 'Heron Point Marina', screens: {
  boats: { label: 'Boats', async render(state) { const d = await api('/office'); return [head('Boats'), d.boats.map((b) => card(b, state, d)), !d.boats.length && h('p', { class: 'muted' }, 'No boats yet.')] } },
  plan: { label: 'Pontoon', async render(state) { const d = await api('/office'); return [head('Pontoon'), h('div', { class: 'berths' }, d.berths.map((x) => h('div', { class: `berth ${x.state ?? 'free'}` }, h('strong', {}, x.code), h('small', {}, x.boat ?? 'free'), h('small', {}, `${x.length} m · ${x.depth} m deep`)))), h('h2', {}, 'Crane diary'), d.lifts.map((l) => h('div', { class: 'card row between' }, `${day(l.date)} ${l.time} · ${l.boat} · ${l.job}`, l.date <= d.today ? h('button', { onclick: guard(async () => { await api(`/lifts/${l.id}/done`, 'POST', {}); await state.show() }) }, 'Done') : null)), !d.lifts.length && h('p', { class: 'muted' }, 'No lifts booked.')] } },
  watch: { label: 'Watch', async render(state) { const d = await api('/office'); return [head('Watch log'), h('div', { class: 'card' }, form([field('Boat', select('boat', [['', 'The marina'], ...d.boats.map((b) => [b.id, b.boat])])), field('What you saw', input('note', { required: true })), h('label', { class: 'row' }, input('tell', { type: 'checkbox' }), 'Tell the owner')], 'Log it', async (v) => { await api('/watch', 'POST', { ...v, tell: !!v.tell }); await state.show() })), d.watch.map((w) => h('p', {}, `${new Date(w.at).toLocaleString()} · ${w.who} · ${w.boat ?? 'marina'} · ${w.note}`))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('boat')) guard(() => boatPage(q.get('boat')))()
else guard(site)()
