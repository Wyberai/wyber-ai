import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const radar = () => { const d = h('div', { class: 'radar', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="14"/><path class="sweep" d="M50 50L50 4A46 46 0 0 1 92 32Z"/><circle class="blip" cx="68" cy="34" r="3"/></svg>'; return d }

async function site() {
  const s = await api('/public/firm')
  const out = h('div', { 'aria-live': 'polite' })
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'Gone, and the gap sealed'), h('p', {}, 'Certified technicians who find how they got in, and use the gentlest method that works.'), h('a', { class: 'cta', href: '#tell' }, 'Request a visit')), h('div', { class: 'mosaic' }, radar(), h('span', {}, 'Find the way in'), h('span', {}, 'Gentlest first'), h('span', {}, 'Seal it'))),
      h('section', { id: 'pests' }, h('h2', {}, 'What we deal with'), h('div', { class: 'tilt' }, s.pests.map((p) => h('a', { class: 'tile', href: '#tell' }, p)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Describe the signs', 'Inspect and price', 'Treat and proof'].map((x) => h('li', {}, x)))),
      h('section', { id: 'tell', class: 'card' }, h('h2', {}, 'Describe the signs'), form([field('What is it', select('pest', s.pests.map((p) => [p, p]))), field('What have you noticed?', h('textarea', { name: 'signs', rows: 4, required: true })), h('label', { class: 'row' }, input('indoors', { type: 'checkbox' }), 'They are indoors'), h('label', { class: 'row' }, input('bitten', { type: 'checkbox' }), 'Someone has been stung or bitten'), h('label', { class: 'row' }, input('pets', { type: 'checkbox' }), 'There are pets or small children'), h('label', { class: 'row' }, input('business', { type: 'checkbox' }), 'It is a business'), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send it', async (v) => { const r = await api('/public/cases', 'POST', { ...v, indoors: !!v.indoors, bitten: !!v.bitten, pets: !!v.pets, business: !!v.business }); swap(out, h('div', { class: 'card stack' }, r.urgent && h('p', { class: 'urgent' }, `This one is urgent. Ring ${s.phone} now as well.`), v.bitten && h('p', {}, 'If anyone has trouble breathing, ring 999.'), h('a', { href: `/?case=${r.token}` }, 'Open your case page'))) }), out),
      h('footer', {}, h('a', { href: '/?admin' }, 'Technician sign-in'))),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('strong', {}, s.firm), h('a', { href: '#pests' }, 'Pests'), h('a', { href: '#how' }, 'How'), h('a', { href: '#tell' }, 'Visit'), h('a', { href: `tel:${s.phone}` }, 'Ring'))))
}

async function casePage(token, given) {
  const c = given ?? await api('/public/case/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${c.ref} · ${c.pest}`), badge({ new: 'received', quoted: c.accepted ? 'accepted' : 'price ready', treating: 'treating', closed: 'closed' }[c.state], 'good')), h('p', {}, c.address), c.price && h('p', { class: 'figure' }, money(c.price, c.currency)), c.next && h('p', {}, `Next visit ${day(c.next)}`), c.contract && h('p', {}, `Contract visits every ${c.contract} weeks`), c.state === 'quoted' && !c.accepted && h('button', { class: 'primary', onclick: guard(async () => casePage(token, await api(`/public/case/${token}/accept`, 'POST', {}))) }, 'Accept and book the work')),
    c.gaps.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'How they are getting in'), c.gaps.map((g) => h('p', { class: 'row between' }, `${g.place} · ${g.fix}`, badge(g.sealed ? `sealed ${day(g.sealed)}` : 'open', g.sealed ? 'good' : 'bad')))),
    c.visits.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Visits'), c.visits.map((v) => h('div', { class: 'visit' }, h('strong', {}, `${day(v.date)} · ${v.method}`), h('p', {}, v.note), h('p', { class: 'muted' }, `${v.product ? `Product: ${v.product} · ` : ''}${v.activity} activity · ${v.tech}`)))), h('p', { class: 'muted' }, `Ring ${c.phone}`)))
}

function card(c, state, d) {
  const post = async (body) => { await api(`/cases/${c.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === c.id, ontoggle: (e) => { if (e.target.open) state.open = c.id } }, h('summary', {}, `${c.ref} · ${c.address} · ${c.pest} `, c.urgent ? badge('urgent', 'bad') : null, badge(c.state, c.state === 'closed' ? 'good' : 'warn'), c.due ? badge('visit due', 'bad') : null), h('p', { class: 'muted' }, `${c.name} · ${c.phone} · ${c.email}${c.pets ? ' · pets or children' : ''}${c.business ? ' · business' : ''}${c.price ? ` · ${money(c.price, d.currency)}${c.accepted ? ' accepted' : ''}${c.paid ? ', paid' : ''}` : ''}${c.next ? ` · next ${day(c.next)}` : ''}`), h('p', {}, c.signs),
    c.visits.map((v) => h('p', {}, `${day(v.date)} · ${v.method} ${v.product} · ${v.activity} · ${v.note}`)),
    c.gaps.map((g) => h('div', { class: 'row between' }, `${g.place} · ${g.fix}`, g.sealed ? badge('sealed', 'good') : h('button', { onclick: guard(() => post({ what: 'seal', gap: g.id })) }, `Sealed: ${g.place}`))),
    ['new', 'quoted'].includes(c.state) && !c.accepted && form([field('Price', input('price', { type: 'number', step: '0.01', value: c.price ? c.price / 100 : '', required: true })), field('Entry points, one a line: where - fix', h('textarea', { name: 'gaps', rows: 3 }, c.gaps.map((g) => `${g.place} - ${g.fix}`).join('\n')))], 'Send inspection', (v) => post({ what: 'inspect', price: toCents(v.price), gaps: v.gaps })),
    c.accepted && c.state !== 'closed' && form([h('div', { class: 'row' }, field('Method', select('method', d.methods.map((m) => [m, m]))), field('Activity seen', select('activity', d.activity.map((m) => [m, m]))), field('Next visit', input('next', { type: 'date', min: d.today }))), field('Product used', input('product')), field('What you did', input('note', { required: true })), c.pets ? h('label', { class: 'row' }, input('petsafe', { type: 'checkbox' }), 'Out of reach of pets and children') : null], 'Record visit', (v) => post({ what: 'visit', ...v, petsafe: !!v.petsafe })),
    c.business && c.state !== 'closed' ? form([field('Contract: weeks between visits', input('weeks', { type: 'number', min: 2, max: 26, value: c.contract ?? 8 }))], 'Set contract', (v) => post({ what: 'contract', ...v })) : null,
    h('div', { class: 'row' }, c.accepted && !c.paid ? h('button', { onclick: guard(() => post({ what: 'paid' })) }, `Paid: ${c.ref}`) : null, c.state !== 'closed' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Close ${c.ref}?`)) await post({ what: 'close' }) }) }, 'Close case')))
}

const admin = () => shell({ root, appName: 'Harbinger Pest Control', screens: {
  cases: { label: 'Cases', async render(state) { const d = await api('/desk'); return [head('Cases'), d.cases.map((c) => card(c, state, d)), !d.cases.length && h('p', { class: 'muted' }, 'No cases yet.')] } },
  log: { label: 'Product log', async render() { const d = await api('/desk'); const list = d.cases.flatMap((c) => c.visits.filter((v) => v.product).map((v) => ({ ...v, ref: c.ref }))); return [head('Product log'), list.map((v) => h('div', { class: 'card row between' }, `${day(v.date)} · ${v.ref} · ${v.product} · ${v.tech}`, badge(v.method))), !list.length && h('p', { class: 'muted' }, 'No products used yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('case')) guard(() => casePage(q.get('case')))()
else guard(site)()
