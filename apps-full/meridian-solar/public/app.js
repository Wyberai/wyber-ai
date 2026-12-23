import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, bars, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const area = (name, label, value = '') => { const t = h('textarea', { name, rows: 4, 'aria-label': label, required: true }); t.value = value; return t }
const sun = () => h('div', { class: 'sky', 'aria-hidden': 'true' }, h('b'), h('div', { class: 'roof' }, Array.from({ length: 10 }, (_, i) => h('i', { style: `--i:${i}` }))))
const STATE = { survey: 'survey booked', proposed: 'proposal sent', installing: 'installing', live: 'generating', 'not worth it': 'we advise against' }

async function site() {
  const f = await api('/public/firm')
  const facing = select('facing', f.facing.map((x) => [x, x])), shade = select('shade', f.shade.map((x) => [x, x]))
  const pitch = input('pitch', { type: 'number', min: 0, max: 60, value: 35 }), panels = input('panels', { type: 'number', min: 4, max: 40, value: 10 }), battery = input('battery', { type: 'checkbox' })
  const result = h('div', { class: 'result', 'aria-live': 'polite' })
  const gather = () => ({ facing: facing.value, shade: shade.value, pitch: pitch.value, panels: panels.value, battery: battery.checked })
  const work = guard(async () => { const e = await api('/public/estimate', 'POST', gather()); result.replaceChildren(h('p', { class: 'figure' }, `${e.yearly.toLocaleString()} kWh a year`), h('p', {}, `${e.kw} kW · about ${money(e.price, f.currency)} · saves about ${money(e.saving, f.currency)} a year`), h('p', { class: e.worth ? 'good' : 'error' }, e.worth ? `Pays for itself in about ${e.years} years.` : `About ${e.years} years to pay back. We would not recommend it as it stands.`)) })
  for (const x of [facing, shade, pitch, panels, battery]) x.addEventListener('change', work)
  work()
  const jobs = ['Starter array', 'Family array', 'Battery add-on', 'Full home', 'Garage roof', 'Inverter swap', 'Panel clean', 'Performance check']
  swap(root, h('div', { class: 'site' },
    h('section', { class: 'stack-hero' }, h('p', { class: 'eyebrow' }, f.firm), h('h1', {}, 'Know what your roof can really do'), h('p', {}, 'Installers who show you the shading model and tell you when a roof is not worth it.'), h('a', { class: 'cta', href: '#roof' }, 'Request a survey'), sun()),
    h('section', { id: 'jobs' }, h('h2', {}, 'What we fit'), h('div', { class: 'marquee' }, h('div', {}, jobs.concat(jobs).map((j, i) => h('span', { 'aria-hidden': String(i >= jobs.length) }, j))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Roof survey', 'Honest yield estimate', 'Installed in two days'].map((x) => h('li', {}, x)))),
    h('section', { id: 'roof', class: 'card' }, h('h2', {}, 'Your roof'), h('div', { class: 'row two' }, field('Faces', facing), field('Shade', shade)), h('div', { class: 'row two' }, field('Pitch, degrees', pitch), field('Panels', panels)), h('label', { class: 'row' }, battery, 'With a battery'), result, h('p', { class: 'muted' }, `Assumes ${f.perkw} kWh a year per kW facing south and ${f.unit}p a unit. The survey checks all of it.`), h('h2', {}, 'Request a survey'), form([field('Day', select('survey', f.surveys.map((d) => [d, day(d)]))), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Request a survey', async (v) => { const r = await api('/public/homes', 'POST', { ...v, ...gather() }); location.href = `/?roof=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Team sign-in')),
    h('nav', { class: 'dock', 'aria-label': 'Sections' }, h('a', { href: '#jobs' }, 'Fit'), h('a', { href: '#how' }, 'How'), h('a', { href: '#roof' }, 'Roof'))))
}

async function roofPage(token, given) {
  const x = given ?? await api('/public/home/' + token)
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, x.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, x.address), badge(STATE[x.state] ?? x.state, x.state === 'not worth it' ? 'bad' : x.state === 'live' ? 'good' : 'warn')), x.state === 'survey' && h('p', {}, `Survey on ${day(x.survey)}. First estimate: ${x.estimate.yearly} kWh a year.`), x.proposal && h('p', {}, x.proposal), x.price && h('p', { class: 'figure' }, money(x.price, x.currency)), x.yearly && h('p', {}, `${x.panels} panels, ${x.yearly} kWh a year expected.`), x.state === 'proposed' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Accept this proposal?')) await roofPage(token, await api('/public/home/' + token, 'POST', { what: 'accept' })) }) }, 'Accept proposal')),
    x.steps.length > 0 && h('ol', { class: 'card track' }, x.steps.map((s) => h('li', { class: s.done ? 'done' : '' }, s.name, s.done && h('small', {}, ` ${day(s.done)}`)))),
    x.output.length > 0 && h('div', { class: 'card stack' }, h('h2', {}, 'What it made'), bars('kWh by month', x.output.map((m) => ({ name: m.month.slice(5), value: m.kwh }))), x.output.map((m) => h('div', { class: 'row between' }, m.month, h('span', {}, `${m.kwh} of ${m.expected} kWh expected`))), x.behind && h('p', { class: 'error' }, 'Three months well under. Ask us for a performance check.'))))
}

function card(x, state, d) {
  const post = async (body) => { await api(`/homes/${x.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card stack', open: state.open === x.id, ontoggle: (e) => { if (e.target.open) state.open = x.id } }, h('summary', {}, `${x.address} · ${x.name} `, badge(STATE[x.state] ?? x.state, x.state === 'live' ? 'good' : 'warn'), x.behind ? badge('under target', 'bad') : null), h('p', {}, `${x.facing}, ${x.pitch}°, shade: ${x.shade.toLowerCase()}, ${x.panels} panels${x.battery ? ' with battery' : ''}`), h('p', { class: 'muted' }, `${x.phone} · ${x.email} · survey ${day(x.survey)} · model says ${x.estimate.yearly} kWh, ${x.estimate.years} yr payback`),
    ['survey', 'proposed'].includes(x.state) && [form([h('div', { class: 'row' }, field('Panels', input('panels', { type: 'number', value: x.panels })), field('kWh a year', input('yearly', { type: 'number', value: x.yearly ?? x.estimate.yearly })), field('Price', input('price', { type: 'number', value: (x.price ?? x.estimate.price) / 100 }))), field('What you found', area('proposal', 'What you found', x.proposal))], 'Send proposal', (v) => post({ what: 'propose', ...v, price: toCents(v.price) })), h('button', { class: 'ghost', onclick: guard(async () => { const why = prompt('Tell them why this roof is not worth it'); if (why) await post({ what: 'advise_against', proposal: why }) }) }, 'Advise against')],
    x.state === 'installing' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'step' })) }, `Done: ${x.steps.find((s) => !s.done).name}`),
    x.state === 'live' && form([h('div', { class: 'row' }, field('Month', input('month', { type: 'month', value: d.today.slice(0, 7), max: d.today.slice(0, 7) })), field('kWh', input('kwh', { type: 'number', required: true })))], 'Save reading', (v) => post({ what: 'reading', ...v })),
    h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this file?')) await post({ what: 'close' }) }) }, 'Close'))
}

const admin = () => shell({ root, appName: 'Meridian Solar', screens: {
  jobs: { label: 'Surveys', async render(state) { const d = await api('/jobs'); const list = d.homes.filter((x) => !['installing', 'live'].includes(x.state)); return [head('Surveys and proposals'), list.map((x) => card(x, state, d)), !list.length && h('p', { class: 'muted' }, 'Nothing waiting.')] } },
  fit: { label: 'Installs', async render(state) { const d = await api('/jobs'); const list = d.homes.filter((x) => ['installing', 'live'].includes(x.state)); return [head('Installs and output'), list.map((x) => card(x, state, d)), !list.length && h('p', { class: 'muted' }, 'No installs yet.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { const d = await api('/jobs'); return [head('Admin'), h('div', { class: 'card' }, h('h2', {}, 'Estimate assumptions'), form([field('kWh a year per kW', input('perkw', { type: 'number', value: d.perkw })), field('Pence a unit', input('unit', { type: 'number', value: d.unit }))], 'Save', async (v) => { await api('/settings', 'PATCH', { perkw: String(v.perkw), unit: String(v.unit) }); await state.show() })), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('roof')) guard(() => roofPage(q.get('roof')))()
else guard(site)()
