import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const STATE = { asked: 'being looked at', quoted: 'quote ready', approved: 'approved', bench: 'on the bench', finished: 'finished', gone: 'with you', declined: 'declined' }
const book = () => h('button', { class: 'book', 'aria-label': 'Turn the cover', onclick: (e) => e.currentTarget.classList.toggle('open') }, h('span', { class: 'leaf' }, 'Sewn by hand. Opens flat.'), h('span', { class: 'cover' }, 'Fable Street'))

async function site() {
  const s = await api('/public/bindery')
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.bindery), h('a', { href: '#make' }, 'We bind'), h('a', { href: '#how' }, 'How'), h('a', { href: '#send' }, 'Send'), h('span', {}, `Next free about ${day(s.next)}`)),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Your pages, sewn and covered'), h('p', {}, 'A hand bindery that repairs old favourites and binds new ones to lie flat when open.'), h('a', { class: 'cta', href: '#send' }, 'Send a project')), book()),
      h('section', { id: 'make' }, h('h2', {}, 'We bind'), h('div', { class: 'marquee' }, h('div', {}, s.kinds.concat(s.kinds).map((k, i) => h('span', { 'aria-hidden': String(i >= s.kinds.length) }, k))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Describe the book', 'We quote and sample', 'Bound by hand'].map((x) => h('li', {}, x)))),
      h('section', { id: 'send', class: 'card' }, h('h2', {}, 'Describe the book'), form([field('What shall we make?', select('kind', s.kinds.map((k) => [k, k]))), h('div', { class: 'row' }, field('Cover', select('cover', s.covers.map((c) => [c, c]))), field('Copies', input('copies', { type: 'number', min: 1, value: 1 })), field('Pages', input('pages', { type: 'number', min: 0, value: 80 }))), field('Tell us about it', h('textarea', { name: 'detail', rows: 4, required: true })), field('Lettering on the cover, if any', input('lettering')), field('Needed by (optional)', input('needed', { type: 'date' })), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send', async (v) => { const r = await api('/public/projects', 'POST', v); location.href = `/?project=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Bindery sign-in')))))
}

async function projectPage(token, given) {
  const p = given ?? await api('/public/project/' + token)
  const post = async (body) => projectPage(token, await api('/public/project/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.bindery), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, p.kind), badge(STATE[p.state], p.state === 'declined' ? 'bad' : 'good')), h('p', {}, `${p.copies} × ${p.cover.toLowerCase()} · ${p.detail}`), p.sample && h('p', {}, `Proposed: ${p.sample}`), p.price && h('p', { class: 'figure' }, money(p.price, p.currency)), p.paid > 0 && h('p', {}, `Paid ${money(p.paid, p.currency)}`), p.ready && p.state === 'bench' && h('p', {}, `Ready about ${day(p.ready)}`), p.state === 'approved' && h('p', {}, 'Pay half and bring or post your pages.')),
    p.state === 'quoted' && h('div', { class: 'card' }, h('p', {}, `Approve today and it should be ready about ${day(p.about)}.`), form([field('Lettering, exactly as it should be stamped', input('lettering', { value: p.lettering })), h('label', { class: 'row' }, input('proofed', { type: 'checkbox' }), 'I have checked the lettering letter by letter')], 'Approve', (v) => post({ what: 'approve', lettering: v.lettering, proofed: !!v.proofed }))),
    h('div', { class: 'card stack' }, h('h2', {}, 'Messages'), p.talk.map((m) => h('p', {}, h('strong', {}, m.who === 'you' ? 'You: ' : 'Bindery: '), m.body)), form([field('Write to the bench', input('body', { required: true }))], 'Send message', (v) => post({ what: 'say', ...v })))))
}

function card(p, state, d) {
  const post = async (body) => { await api(`/projects/${p.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.name} · ${p.kind} `, badge(STATE[p.state], 'warn'), p.late ? badge('will be late', 'bad') : null), h('p', { class: 'muted' }, `${p.email} · ${p.copies} × ${p.cover} · ${p.pages} pages${p.needed ? ` · needed ${p.needed}` : ''}${p.ready ? ` · ready ${p.ready}` : ''}`), h('p', {}, p.detail), p.lettering && h('p', {}, `Lettering: “${p.lettering}”`), p.price && h('p', {}, `${money(p.price, d.currency)} · paid ${money(p.paid, d.currency)} · ${p.hours} h`), p.talk.map((m) => h('p', { class: 'muted' }, `${m.who}: ${m.body}`)),
    ['asked', 'quoted'].includes(p.state) && form([h('div', { class: 'row' }, field('Price', input('price', { type: 'number', step: '0.01', value: p.price ? p.price / 100 : '', required: true })), field('Bench hours', input('hours', { type: 'number', step: '0.5', value: p.hours ?? '', required: true }))), field('Sample: materials proposed', input('sample', { value: p.sample, required: true }))], 'Send quote', (v) => post({ what: 'quote', price: toCents(v.price), hours: v.hours, sample: v.sample })),
    p.price && !['asked', 'quoted'].includes(p.state) && p.paid < p.price && form([field('Payment received', input('amount', { type: 'number', step: '0.01', required: true }))], 'Record payment', (v) => post({ what: 'payment', amount: toCents(v.amount) })),
    h('div', { class: 'row' }, p.state === 'approved' && h('button', { onclick: guard(() => post({ what: 'received' })) }, 'Pages received'), p.state === 'bench' && h('button', { onclick: guard(() => post({ what: 'finished' })) }, 'Finished'), p.state === 'finished' && h('button', { onclick: guard(() => post({ what: 'out' })) }, 'Handed over')),
    form([field('Message the customer', input('body', { required: true }))], 'Send message', (v) => post({ what: 'say', ...v })),
    ['asked', 'quoted'].includes(p.state) && form([field('Cannot take it on because', input('why', { required: true }))], 'Decline', (v) => post({ what: 'decline', ...v })))
}

const admin = () => shell({ root, appName: 'Fable Street Bookbinding', screens: {
  projects: { label: 'Projects', async render(state) { const d = await api('/bench'); return [head('Projects'), h('p', { class: 'muted' }, `${d.queue} hours on the bench · next free about ${day(d.next)}`), d.projects.map((p) => card(p, state, d)), !d.projects.length && h('p', { class: 'muted' }, 'No projects yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('project')) guard(() => projectPage(q.get('project')))()
else guard(site)()
