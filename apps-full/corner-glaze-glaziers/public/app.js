import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const STEP = { called: 'called in', safe: 'made safe', quoted: 'price ready', ordered: 'glass ordered', ready: 'glass in', fitted: 'fitted', cancelled: 'cancelled' }

async function site() {
  const s = await api('/public/firm')
  const out = h('div', { 'aria-live': 'polite' })
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'side', 'aria-label': 'Sections' }, h('strong', {}, s.firm), h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#call' }, 'Call us out'), h('a', { class: 'ring', href: `tel:${s.phone}` }, s.phone)),
    h('main', {},
      h('section', { class: 'centre' }, h('div', { class: 'pane', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('b')), h('h1', {}, 'Boarded today, glazed this week'), h('p', {}, 'Glaziers who make the opening safe first and measure properly second, at a price given up front.'), h('a', { class: 'cta', href: '#call' }, 'Call us out')),
      h('section', { id: 'work' }, h('h2', {}, 'What we fit'), h('div', { class: 'tilt' }, s.services.map((x) => h('a', { class: 'tile', href: '#call' }, x)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Tell us the break', 'Make safe', 'Fit the new unit'].map((x) => h('li', {}, x)))),
      h('section', { id: 'call', class: 'card' }, h('h2', {}, 'Tell us the break'), form([field('What do you need?', select('service', s.services.map((x) => [x, x]))), h('label', { class: 'row' }, input('open', { type: 'checkbox' }), 'It is open to the weather or unsafe now'), field('What has happened?', h('textarea', { name: 'broken', rows: 3, required: true })), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send it', async (v) => { const r = await api('/public/calls', 'POST', { ...v, open: !!v.open }); swap(out, h('div', { class: 'card stack' }, r.urgent && h('p', { class: 'urgent' }, `Keep people away from the glass and ring ${s.phone} now.`), h('a', { href: `/?job=${r.token}` }, 'Follow your job'))) }), out),
      h('footer', {}, h('a', { href: '/?admin' }, 'Glazier sign-in')))))
}

async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, j.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${j.ref} · ${j.service}`), badge(STEP[j.state], j.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, j.address), j.open && h('p', { class: 'urgent' }, `Keep clear of the glass. ${j.eta ? `We expect to be with you ${j.eta}.` : 'We will tell you when to expect us.'}`), j.boarded && h('p', {}, `Made safe ${j.boarded.replace(/^(\S+)/, (d) => day(d))}`), j.price && h('p', {}, `${j.glass}, ${j.width} × ${j.height} mm`), j.price && h('p', { class: 'figure' }, money(j.price, j.currency)), j.fit && h('p', {}, `Fitting ${day(j.fit)}`), j.paid ? badge('paid', 'good') : null, j.state === 'quoted' && h('button', { class: 'primary', onclick: guard(async () => jobPage(token, await api(`/public/job/${token}/accept`, 'POST', {}))) }, 'Yes, order the glass')), h('p', { class: 'muted' }, `Ring ${j.phone}`)))
}

function card(j, state, d) {
  const post = async (body, path = '') => { await api(`/jobs/${j.id}${path}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === j.id, ontoggle: (e) => { if (e.target.open) state.open = j.id } }, h('summary', {}, `${j.ref} · ${j.address} · ${j.service} `, j.open_ ? badge(`open ${j.waiting} min`, 'bad') : null, badge(STEP[j.state], j.state === 'fitted' ? 'good' : 'warn')), h('p', { class: 'muted' }, `${j.name} · ${j.phone} · ${j.email}${j.eta ? ` · told them ${j.eta}` : ''}${j.price ? ` · ${j.glass} ${j.width}×${j.height} · ${money(j.price, d.currency)}` : ''}${j.fit ? ` · fit ${day(j.fit)}` : ''}`), h('p', {}, j.broken),
    j.state === 'called' && [form([field('When you will be there', input('eta', { value: j.eta, required: true }))], 'Tell them', (v) => post({ what: 'eta', ...v })), h('button', { class: 'primary', onclick: guard(() => post({ what: 'board' })) }, 'Made safe')],
    ['called', 'safe', 'quoted'].includes(j.state) && !j.open_ && form([h('div', { class: 'row' }, field('Width mm', input('width', { type: 'number', value: j.width ?? '', required: true })), field('Height mm', input('height', { type: 'number', value: j.height ?? '', required: true }))), h('div', { class: 'row' }, field('Where is it?', select('place', d.places.map((x) => [x, x]), j.place ?? d.places[0])), field('Glass', select('glass', d.glass.map((x) => [x, x]), j.glass ?? d.glass[1])))], 'Send price', (v) => post({ what: 'measure', ...v })),
    j.state === 'ordered' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'arrived' })) }, 'Glass arrived'),
    j.state === 'ready' && [form([field('Fitting date', input('date', { type: 'date', min: d.today, value: j.fit ?? d.today }))], 'Set fitting', (v) => post({ what: 'fit', ...v })), j.fit && j.fit <= d.today && h('button', { class: 'primary', onclick: guard(() => post({ what: 'fitted' })) }, 'Fitted')],
    j.state === 'fitted' && !j.paid ? h('button', { onclick: guard(() => post({}, '/paid')) }, `Paid: ${j.ref}`) : null,
    ['called', 'safe', 'quoted'].includes(j.state) ? h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this job?')) await post({ what: 'cancel' }) }) }, 'Cancel job') : null)
}

const admin = () => shell({ root, appName: 'Corner Glaze Glaziers', screens: {
  jobs: { label: 'Call outs', async render(state) { const d = await api('/van'); return [head('Call outs'), d.jobs.map((j) => card(j, state, d)), !d.jobs.length && h('p', { class: 'muted' }, 'No calls.')] } },
  order: { label: 'Glass order', async render() { const d = await api('/van'); const list = d.jobs.filter((j) => j.state === 'ordered'); return [head('Glass on order'), list.map((j) => h('div', { class: 'card row between' }, `${j.ref} · ${j.width} × ${j.height} mm · ${j.place}`, badge(j.glass, 'good'))), !list.length && h('p', { class: 'muted' }, 'Nothing on order.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('job')) guard(() => jobPage(q.get('job')))()
else guard(site)()
