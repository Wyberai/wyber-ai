import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const RATING = { 1: ['fine', 'good'], 2: ['attention', 'warn'], 3: ['serious', 'bad'] }

async function site() {
  const s = await api('/public/firm')
  const work = [['Condition report', 'What is wrong, in colours'], ['Homebuyer survey', 'For most houses'], ['Building survey', 'For old or altered homes'], ['Damp check', 'Meter readings, not guesses'], ['Roof report', 'From the loft and the street'], ['Party wall', 'Before anyone knocks through'], ['Valuation', 'For lending or probate'], ['Snagging visit', 'New builds, before you sign']]
  const result = h('div', { 'aria-live': 'polite' })
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, s.firm), h('nav', {}, h('a', { href: '#what' }, 'Surveys'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book'))),
    h('main', {},
      h('section', { class: 'giant' }, h('h1', {}, 'Know the house before you buy it'), h('p', {}, 'Chartered surveyors who phone you with the headlines before the written report arrives.'), h('a', { class: 'cta', href: '#book' }, 'Book a survey')),
      h('section', { id: 'what' }, h('h2', {}, 'What we look at'), h('ul', { class: 'rows' }, work.map(([t, n]) => h('li', {}, h('a', { href: '#book' }, h('strong', {}, t), h('span', {}, n)))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Send the listing', 'We inspect', 'Report you can read'].map((x) => h('li', {}, x)))),
      h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Send the listing'), form([field('Survey', select('level', s.levels.map((l) => [l, `${l}, from £${s.from[l]}`]), 'Homebuyer')), field('Address of the house', input('address', { required: true })), field('Link to the listing (optional)', input('listing')), h('div', { class: 'row' }, field('Asking price in pounds', input('value', { type: 'number', min: 10000, required: true })), field('Year built, roughly', input('built', { type: 'number', min: 1500, required: true }))), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Get my fee', async (v) => { const r = await api('/public/surveys', 'POST', v); swap(result, h('div', { class: 'card stack' }, h('p', { class: 'figure' }, money(r.fee, s.currency)), h('p', {}, r.advise === v.level ? 'That is the level we would suggest for its age.' : `For a house of that age we would usually suggest a ${r.advise} survey. Ring us if unsure.`), h('a', { href: `/?survey=${r.token}` }, 'Your survey page'))) }), result),
      h('footer', {}, h('a', { href: '/?admin' }, 'Surveyor sign-in')))))
}

async function surveyPage(token) {
  const s = await api('/public/survey/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, s.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, s.ref), badge({ asked: 'received', booked: 'inspection booked', writing: 'being written', released: 'report ready', cancelled: 'cancelled' }[s.state], s.state === 'cancelled' ? 'bad' : 'good')), h('p', {}, s.address), h('p', {}, `${s.level} survey · ${money(s.fee, s.currency)} · ${s.paid ? 'paid' : 'to pay before release'}`), s.visit && h('p', {}, `${day(s.visit)} at ${s.time} with ${s.surveyor}`)),
    s.summary && h('div', { class: 'card' }, h('h2', {}, 'The headlines'), h('p', {}, s.summary)),
    s.state === 'released' && h('div', { class: 'card stack' }, h('h2', {}, 'Report'), s.findings.map((f) => h('div', { class: 'finding' }, h('div', { class: 'row between' }, h('strong', {}, f.area), badge(RATING[f.rating][0], RATING[f.rating][1])), h('p', {}, f.note), f.cost > 0 && h('p', { class: 'muted' }, `Allow about ${money(f.cost, s.currency)}`))), h('p', { class: 'figure' }, money(s.repairs, s.currency)), h('p', {}, 'Likely repairs in total'), h('button', { onclick: () => print() }, 'Print or save')),
    h('p', { class: 'muted' }, `Questions: ${s.phone}`)))
}

function card(s, state, d) {
  const post = async (body) => { await api(`/surveys/${s.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === s.id, ontoggle: (e) => { if (e.target.open) state.open = s.id } }, h('summary', {}, `${s.ref} · ${s.address} `, badge(s.state, s.state === 'released' ? 'good' : 'warn'), s.paid ? null : badge('unpaid')), h('p', { class: 'muted' }, `${s.name} · ${s.phone} · ${s.email} · ${s.level}${s.level !== s.advise ? ` (we would advise ${s.advise})` : ''} · built ${s.built} · ${money(s.fee, d.currency)}${s.listing ? ` · ${s.listing}` : ''}`),
    ['asked', 'booked'].includes(s.state) && form([h('div', { class: 'row' }, field('Inspection date', input('date', { type: 'date', min: d.today, value: s.visit ?? d.today })), field('Time', input('time', { type: 'time', value: s.time ?? '10:00' })))], 'Book inspection', (v) => post({ what: 'book', ...v })),
    s.findings.map((f) => h('div', { class: 'row between' }, `${f.area} · ${RATING[f.rating][0]} · ${f.note}`, s.state === 'writing' && !s.called ? h('button', { class: 'ghost', 'aria-label': `Remove ${f.area}`, onclick: guard(() => post({ what: 'unfind', finding: f.id })) }, '×') : null)),
    ['booked', 'writing'].includes(s.state) && s.visit <= d.today && form([h('div', { class: 'row' }, field('Part of the house', select('area', d.areas.map((a) => [a, a]))), field('Rating', select('rating', [[1, 'Fine'], [2, 'Needs attention'], [3, 'Serious']], 2)), field('Likely cost', input('cost', { type: 'number', value: 0 }))), field('What you found', input('note', { required: true }))], 'Add finding', (v) => post({ what: 'finding', ...v, cost: toCents(v.cost) })),
    s.state === 'writing' && form([field('Headlines you gave on the phone', input('summary', { value: s.summary, required: true }))], 'Record the call', (v) => post({ what: 'call', ...v })),
    h('div', { class: 'row' }, !s.paid && h('button', { onclick: guard(() => post({ what: 'paid' })) }, 'Fee received'), s.state === 'writing' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'release' })) }, 'Release report'), ['asked', 'booked'].includes(s.state) && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel this survey?')) await post({ what: 'cancel' }) }) }, 'Cancel')))
}

const admin = () => shell({ root, appName: 'Ravenscroft Surveyors', screens: {
  surveys: { label: 'Surveys', async render(state) { const d = await api('/office'); return [head('Surveys'), d.surveys.map((s) => card(s, state, d)), !d.surveys.length && h('p', { class: 'muted' }, 'No surveys yet.')] } },
  diary: { label: 'Diary', async render() { const d = await api('/office'); const list = d.surveys.filter((s) => s.visit && s.visit >= d.today && s.state !== 'released'); return [head('Diary'), list.map((s) => h('div', { class: 'card row between' }, `${day(s.visit)} ${s.time} · ${s.address}`, badge(s.surveyor))), !list.length && h('p', { class: 'muted' }, 'No inspections booked.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('survey')) guard(() => surveyPage(q.get('survey')))()
else guard(site)()
