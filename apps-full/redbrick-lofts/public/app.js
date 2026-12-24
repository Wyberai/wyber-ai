import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const STATE = { survey: 'survey', unsuitable: 'will not work', quoting: 'being priced', quoted: 'your decision', accepted: 'accepted', building: 'on site', done: 'finished' }
const flip = (a, b) => h('button', { class: 'flip', 'aria-label': `${a.title}. ${b.title}`, onclick: (e) => e.currentTarget.classList.toggle('turned') }, h('span', { class: 'face' }, a.art, h('b', {}, a.title)), h('span', { class: 'face back' }, b.art, h('b', {}, b.title)))
const house = (dormer) => { const d = h('span', { 'aria-hidden': 'true' }); d.innerHTML = `<svg viewBox="0 0 200 140"><path class="wall" d="M30 70h140v62H30z"/><path class="roof" d="M20 72L100 14l80 58z"/>${dormer ? '<path class="dorm" d="M96 30h50v32H96z"/><path class="pane" d="M106 36h13v20h-13zM124 36h13v20h-13z"/>' : ''}<path class="pane" d="M52 88h28v24H52zM120 88h28v24h-28z"/></svg>`; return d }

async function site() {
  const s = await api('/public/firm')
  const result = h('p', { class: 'result', 'aria-live': 'polite' })
  swap(root, h('div', { class: 'site' },
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Attics that earn their keep'), h('p', {}, 'Loft specialists who start by measuring whether it will work, and say so when it will not.'), h('a', { class: 'cta', href: '#survey' }, 'Get a survey')), flip({ title: 'Now: boxes and dust', art: house(false) }, { title: 'After: a room', art: house(true) })),
      h('section', { id: 'what' }, h('h2', {}, 'What we build'), h('div', { class: 'tilt' }, [...s.types.map((t) => [t, `from about ${s.need[t]} cm at the ridge`]), ...s.extras.map((e) => [e, 'optional extra'])].map(([t, n]) => h('article', {}, h('h3', {}, t), h('p', {}, n))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Head height check', 'Drawings and fixed price', 'Built without you moving out'].map((x) => h('li', {}, x)))),
      h('section', { id: 'survey', class: 'card' }, h('h2', {}, 'Head height check'), h('p', { class: 'muted' }, 'Measure from the top of the floor joists to the underside of the ridge.'), form([field('Loft type', select('type', s.types.map((t) => [t, t]))), field('Height in centimetres', input('height', { type: 'number', min: 50, max: 500, required: true })), field('Your name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Ask for a survey', async (v) => { const r = await api('/public/jobs', 'POST', v); swap(result, `${r.likely.fits ? 'Looks promising. ' : 'It may be tight: '}${r.likely.why} `, h('a', { href: `/?job=${r.token}` }, 'Open your page')) }), result),
      h('footer', {}, h('a', { href: '/?admin' }, 'Office sign-in'))),
    h('aside', {}, h('strong', {}, s.firm), h('a', { href: '#what' }, 'We build'), h('a', { href: '#how' }, 'How'), h('a', { href: '#survey' }, 'Survey'), h('a', { href: `tel:${s.phone}` }, s.phone))))
}

async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const post = async (body) => jobPage(token, await api('/public/job/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, j.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, j.type), badge(STATE[j.state], j.state === 'unsuitable' ? 'bad' : 'good')), h('p', {}, j.address), j.survey && j.state === 'survey' && h('p', {}, `Survey on ${day(j.survey)}`), j.notes && h('p', {}, j.notes), j.price && h('p', { class: 'figure' }, money(j.total, j.currency)), j.price && h('p', { class: 'muted' }, `Fixed price ${money(j.price, j.currency)}${j.start ? ` · starting ${day(j.start)}` : ''}`)),
    j.extras.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'Extras'), j.extras.map((e) => h('div', { class: 'row between' }, `${e.name} · ${money(e.price, j.currency)}`, e.state === 'offered' || j.state === 'quoted' ? h('span', { class: 'row' }, h('button', { class: e.state === 'yes' ? 'primary' : '', 'aria-label': `Yes to ${e.name}`, onclick: guard(() => post({ what: 'extra', extra: e.id, yes: true })) }, 'Yes'), h('button', { class: 'ghost', 'aria-label': `No to ${e.name}`, onclick: guard(() => post({ what: 'extra', extra: e.id, yes: false })) }, 'No')) : badge(e.state === 'yes' ? 'agreed' : 'declined', e.state === 'yes' ? 'good' : '')))),
    j.state === 'quoted' && h('div', { class: 'card' }, form([field('Type your name to accept the fixed price', input('signature', { required: true }))], 'Accept', (v) => post({ what: 'accept', ...v }))),
    j.stages.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Payments follow the work'), j.stages.map((s) => h('div', { class: 'row between' }, h('span', {}, `${s.name}${s.note ? ` · ${s.note}` : ''}`), h('span', { class: 'row' }, money(s.amount, j.currency), badge(s.paid ? 'paid' : s.done ? 'due' : 'not yet', s.paid ? 'good' : s.done ? 'warn' : ''))))), h('p', { class: 'muted' }, `Questions: ${j.phone}`)))
}

function card(j, state, d) {
  const post = async (body) => { await api(`/jobs/${j.id}`, 'POST', body); await state.show() }
  const due = j.stages.find((s) => s.done && !s.paid), next = j.stages.find((s) => !s.done)
  return h('details', { class: 'card', open: state.open === j.id, ontoggle: (e) => { if (e.target.open) state.open = j.id } }, h('summary', {}, `${j.name} · ${j.type} `, badge(STATE[j.state], j.state === 'unsuitable' ? 'bad' : 'warn'), due ? badge(`${money(due.amount, d.currency)} due`, 'bad') : null), h('p', { class: 'muted' }, `${j.address} · ${j.phone} · ${j.email} · they measured ${j.guess} cm`), j.notes && h('p', {}, j.notes),
    j.state === 'survey' && form([field('Survey date', input('date', { type: 'date', min: d.today, value: j.survey ?? d.today }))], 'Book survey', (v) => post({ what: 'book', ...v })),
    ['survey', 'unsuitable', 'quoting'].includes(j.state) && form([h('div', { class: 'row' }, field('Ridge height cm', input('height', { type: 'number', value: j.height ?? '', required: true })), field('Pitch degrees', input('pitch', { type: 'number', value: j.pitch ?? '', required: true })))], 'Record survey', (v) => post({ what: 'survey', ...v })),
    ['quoting', 'quoted'].includes(j.state) && form([field('Fixed price', input('price', { type: 'number', value: j.price ? j.price / 100 : '', required: true })), h('div', { class: 'row' }, d.extras.map((e, i) => field(`${e} (blank to leave out)`, input(`x${i}`, { type: 'number' }))))], 'Send quote', (v) => post({ what: 'quote', price: toCents(v.price), extras: d.extras.map((name, i) => ({ name, price: v[`x${i}`] ? toCents(v[`x${i}`]) : 0 })).filter((e) => e.price) })),
    j.stages.map((s) => h('p', {}, `${s.name} · ${money(s.amount, d.currency)} · ${s.paid ? 'paid' : s.done ? 'due' : 'to do'}`)),
    due && h('button', { onclick: guard(() => post({ what: 'paid' })) }, `Record ${money(due.amount, d.currency)} paid`),
    j.state === 'accepted' && form([field('Start date', input('date', { type: 'date', min: d.today, value: d.today }))], 'Start on site', (v) => post({ what: 'start', ...v })),
    j.state === 'building' && next && form([field('What was done', input('note', { required: true }))], `Mark: ${next.name}`, (v) => post({ what: 'stage', ...v })),
    ['accepted', 'building'].includes(j.state) && form([h('div', { class: 'row' }, field('Change found on site', input('name', { required: true })), field('Price', input('price', { type: 'number', required: true })))], 'Ask the customer', (v) => post({ what: 'extra', name: v.name, price: toCents(v.price) })))
}

const admin = () => shell({ root, appName: 'Redbrick Lofts', screens: {
  jobs: { label: 'Jobs', async render(state) { const d = await api('/yard'); return [head('Jobs'), d.jobs.map((j) => card(j, state, d)), !d.jobs.length && h('p', { class: 'muted' }, 'No jobs yet.')] } },
  money: { label: 'Money', async render() { const d = await api('/yard'); const rows = d.jobs.flatMap((j) => j.stages.filter((s) => s.done && !s.paid).map((s) => ({ ...s, name_: j.name }))); return [head('Due now'), rows.map((s) => h('div', { class: 'card row between' }, `${s.name_} · ${s.name}`, money(s.amount, d.currency))), !rows.length && h('p', { class: 'muted' }, 'Nothing outstanding.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('job')) guard(() => jobPage(q.get('job')))()
else guard(site)()
