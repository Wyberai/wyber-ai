import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const STEP = { enquiry: 'enquiry', visit: 'visit booked', quoted: 'quoted', accepted: 'accepted', panel: 'sample panel', building: 'building', built: 'built', finished: 'finished', dropped: 'closed' }
const materials = (e) => [e.tonnes ? `${e.tonnes} t of stone` : null, e.lime ? `${e.lime} bags of lime` : null, e.sand ? `${e.sand} bags of sand` : null].filter(Boolean).join(', ')

async function site() {
  const s = await api('/public/firm')
  const out = h('div', { 'aria-live': 'polite' })
  const wall = h('div', { class: 'wall', 'aria-hidden': 'true' }, [3, 2, 4, 2, 3, 3, 4, 2, 2, 3, 2, 4].map((f, i) => h('i', { style: `--f:${f};--i:${i}` })))
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('nav', {}, h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#visit' }, 'Visit')), h('strong', {}, s.firm)),
    h('main', {},
      h('section', { class: 'hero' }, wall, h('div', {}, h('h1', {}, 'Walls that look like they were always there'), h('p', {}, 'Stonemasons using lime mortar who build a sample panel before touching the rest.'), h('a', { class: 'cta', href: '#visit' }, 'Arrange a visit'))),
      h('section', { id: 'work' }, h('h2', {}, 'Work we take on'), h('div', { class: 'grid' }, s.work.map((w) => h('a', { class: 'tile', href: '#visit' }, w)))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Look at the stone', 'Sample panel', 'Built to match'].map((x) => h('li', {}, x)))),
      h('section', { id: 'visit', class: 'card' }, h('h2', {}, 'Tell us about the stonework'), form([field('Work', select('work', s.work.map((w) => [w, w]))), field('What is there now, and what do you want?', h('textarea', { name: 'about', rows: 4, required: true })), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Arrange a visit', async (v) => { const r = await api('/public/enquiries', 'POST', v); swap(out, h('p', {}, 'Sent. ', h('a', { href: `/?stone=${r.token}` }, 'Follow your job'))) }), out),
      h('footer', {}, `Ring ${s.phone} · `, h('a', { href: '/?admin' }, 'Mason sign-in')))))
}

const stageList = (list, currency, extra) => h('ul', { class: 'stages' }, list.map((s) => h('li', { class: 'row between' }, h('span', {}, `${s.name} · ${money(s.amount, currency)}`), s.paid ? badge(`paid ${day(s.paid)}`, 'good') : extra?.(s) ?? badge(s.done ? 'due' : 'later', s.done ? 'warn' : ''))))

async function stonePage(token, given) {
  const p = given ?? await api('/public/project/' + token)
  const post = async (body) => stonePage(token, await api('/public/project/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${p.ref} · ${p.work}`), badge(STEP[p.state], p.state === 'dropped' ? 'bad' : 'good')), h('p', {}, p.address), p.visit && h('p', {}, `Visit ${day(p.visit)}`), p.stone && h('p', {}, `Stone: ${p.stone}`), p.estimate && h('p', {}, `${p.estimate.area} m² · ${materials(p.estimate)}`), p.price && h('p', { class: 'figure' }, money(p.price, p.currency)), p.state === 'quoted' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'accept' })) }, 'Accept the price')),
    p.state === 'panel' && h('div', { class: 'card stack' }, h('h2', {}, 'Your sample panel'), h('p', {}, p.panel), p.panelNote ? h('p', { class: 'muted' }, `You asked: ${p.panelNote}. We will build it again.`) : [h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Approve the panel? The rest is built to match it.')) await post({ what: 'approve' }) }) }, 'Approve, build to match'), form([field('Or say what to change', input('note', { required: true }))], 'Ask for changes', (v) => post({ what: 'change', ...v }))]),
    p.stages.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Stage payments'), stageList(p.stages, p.currency)),
    p.diary.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Site diary'), p.diary.map((d) => h('p', {}, `${day(d.date)} · ${d.note} (low ${d.low}°)`))), h('p', { class: 'muted' }, `Ring ${p.phone}`)))
}

function card(p, state, d) {
  const post = async (body) => { await api(`/projects/${p.id}`, 'POST', body); await state.show() }
  return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.ref} · ${p.address} · ${p.work} `, badge(STEP[p.state], p.state === 'finished' ? 'good' : 'warn'), p.panel_note ? badge('changes asked', 'bad') : null), h('p', { class: 'muted' }, `${p.name} · ${p.phone} · ${p.email}${p.visit ? ` · visit ${day(p.visit)}` : ''}${p.price ? ` · ${money(p.price, d.currency)}` : ''}`), h('p', {}, p.about), p.estimate && h('p', {}, `${p.stone}: ${materials(p.estimate)}`), p.panel_note && h('p', {}, `Customer asks: ${p.panel_note}`),
    ['enquiry', 'visit'].includes(p.state) && form([field('Visit date', input('date', { type: 'date', value: p.visit ?? d.today, required: true }))], 'Book visit', (v) => post({ what: 'visit', ...v })),
    ['visit', 'quoted'].includes(p.state) && p.visit <= d.today && form([h('div', { class: 'row' }, field('Length m', input('length', { type: 'number', step: '0.1', required: true })), field('Height m', input('height', { type: 'number', step: '0.1', required: true }))), field('Stone', input('stone', { value: p.stone, required: true })), field('Price', input('price', { type: 'number', step: '0.01', value: p.price ? p.price / 100 : '', required: true }))], 'Send price', (v) => post({ what: 'price', ...v, price: toCents(v.price) })),
    ['accepted', 'panel'].includes(p.state) && form([field('Sample panel', h('textarea', { name: 'note', rows: 2, required: true }, p.panel))], 'Panel ready', (v) => post({ what: 'panel', ...v })),
    p.state === 'building' && form([h('div', { class: 'row' }, field('Lowest temperature °C', input('low', { type: 'number', required: true })), field('Built today', input('note', { required: true })))], 'Add to diary', (v) => post({ what: 'day', ...v })),
    p.state === 'building' && p.diary.length > 0 && h('button', { onclick: guard(() => post({ what: 'built' })) }, 'All built'),
    p.diary.map((x) => h('p', { class: 'muted' }, `${day(x.date)} · ${x.note} · ${x.low}°`)),
    p.stages.length > 0 && stageList(p.stages, d.currency, (s) => (s.done || p.stages.indexOf(s) === 0 && p.state !== 'quoted') ? h('button', { onclick: guard(() => post({ what: 'paid', stage: s.id })) }, `Paid: ${s.name}`) : null),
    !p.stages.some((s) => s.paid) ? h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Close this enquiry?')) await post({ what: 'drop' }) }) }, 'Close') : null)
}

const admin = () => shell({ root, appName: 'Fieldstone Masonry', screens: {
  jobs: { label: 'Jobs', async render(state) { const d = await api('/yard'); return [head('Jobs'), d.projects.map((p) => card(p, state, d)), !d.projects.length && h('p', { class: 'muted' }, 'No enquiries yet.')] } },
  money: { label: 'Money due', async render() { const d = await api('/yard'); const due = d.projects.flatMap((p) => p.stages.filter((s) => s.done && !s.paid).map((s) => ({ ...s, ref: p.ref, who: p.name }))); return [head('Money due'), due.map((s) => h('div', { class: 'card row between' }, `${s.ref} · ${s.who} · ${s.name}`, badge(money(s.amount, d.currency), 'warn'))), !due.length && h('p', { class: 'muted' }, 'Nothing outstanding.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('stone')) guard(() => stonePage(q.get('stone')))()
else guard(site)()
