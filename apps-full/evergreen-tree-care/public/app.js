import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const area = (name, label) => h('textarea', { name, rows: 3, 'aria-label': label, required: true })
const tree = () => h('div', { class: 'tree', 'aria-hidden': 'true' }, h('u'), [[50, 4, 90], [22, 22, 74], [76, 24, 70], [38, 36, 84], [64, 40, 76]].map(([x, y, s], i) => h('i', { style: `left:${x}%;top:${y}%;width:${s}px;height:${s}px;--i:${i}` })))
const STATE = { asked: 'we will be in touch', surveying: 'free look booked', quoted: 'quote waiting', accepted: 'accepted', booked: 'booked', done: 'done', declined: 'declined' }
const PERMIT = { none: 'No tree permit needed', needed: 'Protected tree: we apply to the council', applied: 'Permit applied for', granted: 'Permit granted', refused: 'Permit refused', exempt: 'Dangerous tree: exempt, recorded' }

async function site() {
  const s = await api('/public/firm')
  swap(root, h('div', { class: 'site' },
    h('header', { class: 'top' }, h('strong', {}, s.firm), h('nav', {}, h('a', { href: '#work' }, 'Work'), h('a', { href: '#ask' }, 'Survey'), h('a', { href: `tel:${s.phone}` }, s.phone))),
    h('section', { class: 'stacked' }, tree(), h('h1', {}, 'Climb, cut, clear'), h('p', {}, 'Certified tree surgeons who check for nests and permits before a saw starts.'), h('a', { class: 'cta', href: '#ask' }, 'Request a survey')),
    h('section', { id: 'work' }, h('h2', {}, 'The work'), h('ul', { class: 'rows' }, s.work.map((w) => h('li', {}, h('a', { href: '#ask' }, w))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Free look', 'Written quote', 'Site left tidy'].map((x) => h('li', {}, x)))),
    h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Request a survey'), form([field('Work', select('work', s.work.map((w) => [w, w]))), field('Tell us about the tree', area('about', 'Tell us about the tree')), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for a free look', async (v) => { const r = await api('/public/jobs', 'POST', v); location.href = `/?job=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Yard sign-in'))))
}

async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const answer = (what, ask) => guard(async () => { if (confirm(ask)) await jobPage(token, await api('/public/job/' + token, 'POST', { what })) })
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, j.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, j.work), badge(STATE[j.state], j.state === 'done' ? 'good' : j.state === 'declined' ? 'bad' : 'warn')), h('p', {}, j.address), j.state === 'surveying' && h('p', {}, `We look on ${day(j.survey)}.`), j.date && j.state === 'booked' && h('p', {}, `We come ${day(j.date)}.`), j.nests === 'found' && h('p', { class: 'error' }, 'An active nest stopped work. We will rebook.')),
    j.scope && h('div', { class: 'card stack' }, h('h2', {}, 'Quote'), h('p', {}, j.scope), h('p', { class: 'figure' }, money(j.price, j.currency)), h('p', {}, `${PERMIT[j.permit]}${j.permitref ? ` (${j.permitref})` : ''}`), j.state === 'quoted' && (j.lapsed ? h('p', { class: 'error' }, `This quote ran out. Ring ${j.phone}.`) : [h('p', { class: 'muted' }, `Holds until ${day(j.holds)}.`), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: answer('accept', 'Accept this quote?') }, 'Accept'), h('button', { class: 'ghost', onclick: answer('decline', 'Decline this quote?') }, 'No thanks'))])),
    j.state === 'done' && h('div', { class: 'card' }, h('h2', {}, 'Report'), h('p', {}, j.report), h('p', {}, j.paid ? 'Paid, thank you.' : `To pay: ${money(j.price, j.currency)}`)), h('p', { class: 'muted' }, 'This address is your job page.')))
}

function card(j, state, d) {
  const post = async (body) => { await api(`/jobs/${j.id}`, 'POST', body); await state.show() }
  const dated = (label, what, extra) => form([field(label, input('date', { type: 'date', min: d.today, value: d.today })), extra ?? null], label, (v) => post({ what, ...v }))
  return h('details', { class: 'card', open: state.open === j.id, ontoggle: (e) => { if (e.target.open) state.open = j.id } }, h('summary', {}, `${j.work} · ${j.address} `, badge(STATE[j.state], j.urgent ? 'bad' : 'warn'), j.urgent ? badge('storm', 'bad') : null), h('p', {}, j.about), h('p', { class: 'muted' }, `${j.name} · ${j.phone} · ${j.email}`),
    ['asked', 'surveying'].includes(j.state) && dated('Book the look', 'survey'),
    (['surveying', 'quoted'].includes(j.state) || (j.urgent && j.state === 'asked')) && form([field('What we will do', area('scope', 'What we will do')), field('Price', input('price', { type: 'number', step: '0.01', required: true })), h('label', { class: 'row' }, input('protected', { type: 'checkbox' }), 'Protected tree or conservation area')], 'Send quote', (v) => post({ what: 'quote', scope: v.scope, price: toCents(v.price), protected: !!v.protected })),
    j.scope && h('p', {}, `${j.scope} · ${money(j.price, d.currency)} · ${PERMIT[j.permit]}${j.lapsed ? ' · quote lapsed' : ''}`),
    ['needed', 'applied'].includes(j.permit) && form([h('div', { class: 'row' }, field('Permit', select('permit', [['applied', 'Applied'], ['granted', 'Granted'], ['refused', 'Refused']])), field('Council reference', input('permitref', { required: true })))], 'Record permit', (v) => post({ what: 'permit', ...v })),
    j.state === 'accepted' && dated('Book the climb', 'book', field('Van', select('crew', d.crews.map((c) => [c, c])))),
    j.state === 'booked' && [h('p', {}, `${day(j.date)} · ${j.crew}`), j.date === d.today && j.nests !== 'clear' && h('div', { class: 'row' }, h('button', { onclick: guard(() => post({ what: 'nests', nests: 'clear' })) }, 'No nests'), h('button', { onclick: guard(() => post({ what: 'nests', nests: 'found' })) }, 'Active nest')), j.nests === 'clear' && form([field('What was done and left', area('report', 'What was done and left'))], 'Job done', (v) => post({ what: 'done', ...v }))],
    j.state === 'done' && h('button', { onclick: guard(() => post({ what: 'paid' })) }, `Mark ${money(j.price, d.currency)} paid`))
}

const admin = () => shell({ root, appName: 'Evergreen Tree Care', screens: {
  jobs: { label: 'Jobs', async render(state) { const d = await api('/yard'); return [head('Jobs'), d.jobs.map((j) => card(j, state, d)), !d.jobs.length && h('p', { class: 'muted' }, 'No open jobs.')] } },
  diary: { label: 'Diary', async render() { const d = await api('/yard'); const list = d.jobs.filter((j) => j.state === 'booked').sort((a, b) => a.date.localeCompare(b.date)); return [head('Diary'), list.map((j) => h('div', { class: 'card row between' }, `${day(j.date)} · ${j.crew} · ${j.work} · ${j.address}`, badge(j.nests === 'clear' ? 'nests checked' : 'check nests', j.nests === 'clear' ? 'good' : 'warn'))), !list.length && h('p', { class: 'muted' }, 'Nothing booked.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('job')) guard(() => jobPage(q.get('job')))()
else guard(site)()
