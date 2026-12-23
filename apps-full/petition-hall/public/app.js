import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, bars, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let current = null
const tone = { draft: '', open: 'good', delivered: 'warn', answered: 'good' }

const tally = (n, goal) => h('div', { class: 'tally' }, h('b', {}, n.toLocaleString()), h('span', {}, `of ${goal.toLocaleString()} signatures`), h('div', { class: 'thermo' }, h('i', { style: `width:${Math.min(100, n / goal * 100)}%` })))

async function campaignScreen(state) {
  const c = await api('/campaigns/' + current)
  const boss = state.me.role === 'owner'
  const post = async (what, body) => { const r = await api(`/campaigns/${c.id}/${what}`, 'POST', body); await state.show(); return r }
  const top = Math.max(1, ...c.momentum.map((m) => m.n))
  return [head(c.title, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Campaigns'), c.stage !== 'draft' && h('a', { href: '/?campaign=' + c.slug, target: '_blank' }, 'Public page')), h('div', { class: 'row' }, badge(c.stage, tone[c.stage]), h('span', {}, `to ${c.to_whom} · closes ${c.closes} · ${c.pending} awaiting confirmation`)), tally(c.signatures, c.goal),
    c.stage === 'draft' && h('div', { class: 'card' }, form([field('Title', input('title', { value: c.title, required: true })), field('What you are asking for', h('textarea', { name: 'ask', rows: 6 }, c.ask))], 'Save draft', (v) => post('edit', v)), boss && h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Open for signatures? The wording is fixed from now.')) await post('move', { to: 'open' }) }) }, 'Open for signing')),
    boss && h('div', { class: 'row' }, c.stage === 'open' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Mark as handed over? Signing closes.')) await post('move', { to: 'delivered' }) }) }, 'Delivered'), c.stage !== 'draft' && h('button', { onclick: guard(async () => { const list = await api(`/campaigns/${c.id}/list`); downloadCsv(`${c.slug}.csv`, [['name', 'area', 'date'], ...list.map((x) => [x.name, x.area, new Date(x.confirmed).toISOString().slice(0, 10)])]) }) }, 'Handover list')),
    c.stage === 'delivered' && boss && h('div', { class: 'card' }, form([field('Their response', h('textarea', { name: 'response', rows: 4, required: true }))], 'Publish response', (v) => post('move', { to: 'answered', ...v }))), c.response && h('blockquote', {}, c.response),
    h('div', { class: 'card' }, h('h2', {}, 'Last 14 days'), h('div', { class: 'spark' }, c.momentum.map((m) => h('i', { style: `height:${m.n / top * 100}%`, title: `${m.date}: ${m.n}` })))), bars('Where signers are', c.areas.map((a) => ({ name: a.area, value: a.n }))), c.comments.map((x) => h('p', {}, h('b', {}, `${x.name}, ${x.area}: `), x.comment)),
    boss && c.stage !== 'draft' && h('div', { class: 'card' }, form([field('Send an update to signers who asked for them', h('textarea', { name: 'body', rows: 3, required: true }))], 'Send update', async (v) => { const r = await post('news', v); toast(`Queued for ${r.sent}`) }))]
}

const screens = {
  campaigns: { label: 'Campaigns', async render(state) {
    if (current) return campaignScreen(state)
    const d = await api('/campaigns')
    const add = () => { const x = dialog('New campaign', form([field('Title', input('title', { required: true })), field('What you are asking for', h('textarea', { name: 'ask', rows: 6, required: true })), h('div', { class: 'row' }, field('Addressed to', input('to_whom', { required: true })), field('Goal', input('goal', { type: 'number', value: 500 })), field('Closes', input('closes', { type: 'date', required: true, min: d.today })))], 'Create draft', async (v) => { const r = await api('/campaigns', 'POST', { ...v, goal: Number(v.goal) }); x.close(); current = r.id; await state.show() })) }
    return [head('Campaigns', h('a', { href: '/?campaigns', target: '_blank' }, 'Public list'), h('button', { class: 'primary', onclick: add }, 'New campaign')), table(['Campaign', 'Stage', 'Signatures', 'Goal', 'Closes'], d.campaigns.map((c) => tr([c.title, badge(c.stage, tone[c.stage]), c.signatures, c.goal, c.closes], guard(async () => { current = c.id; await state.show() }))), 'No campaigns yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Organiser'), form([field('Name', input('organiser', { value: state.data.organiser, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function listPage() {
  const d = await api('/public/campaigns')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.organiser), d.campaigns.map((c) => h('a', { class: 'card', href: '/?campaign=' + c.slug }, h('h2', {}, c.title), tally(c.signatures, c.goal))), !d.campaigns.length && h('p', {}, 'Nothing running at the moment.')))
}
async function campaignPage(slug) {
  const c = await api('/public/campaigns/' + slug)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, c.organiser), h('h1', {}, c.title), h('p', {}, `To ${c.to}`), tally(c.signatures, c.goal), h('div', { class: 'ask' }, c.ask), c.response && h('blockquote', {}, h('b', {}, 'Their response: '), c.response), c.delivered && h('p', {}, `Handed over on ${c.delivered}.`), c.open ? h('div', { class: 'card' }, h('h2', {}, 'Sign'), form([field('Name', input('name', { required: true })), field('Email (never shown)', input('email', { type: 'email', required: true })), field('Town or postcode area', input('area', { required: true })), field('Why it matters to you (optional)', input('comment')), h('label', {}, input('public', { type: 'checkbox' }), ' Show my name on this page'), h('label', {}, input('updates', { type: 'checkbox' }), ' Email me updates'), h('label', {}, input('consent', { type: 'checkbox' }), ` I agree that ${c.organiser} holds my details for this campaign and gives my name and area to ${c.to}`)], 'Sign', async (v) => { await api('/public/campaigns/' + slug, 'POST', { ...v, public: !!v.public, updates: !!v.updates, consent: !!v.consent }); toast('Check your email to confirm') })) : badge(`signing ${c.stage === 'open' ? 'closed ' + c.closes : 'has ended'}`), c.news.map((n) => h('div', { class: 'card' }, h('small', {}, n.date), h('p', {}, n.body))), c.names.map((n) => h('p', {}, h('b', {}, `${n.name}, ${n.area}`), n.comment && `: ${n.comment}`))))
}
function tokenPage(kind, token) {
  const label = kind === 'confirm' ? 'Confirm my signature' : 'Remove my signature'
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, label), h('button', { class: 'primary', onclick: guard(async () => { const r = await api(`/public/${kind}/${token}`, 'POST', {}); swap(root, h('div', { class: 'page card' }, h('p', {}, kind === 'confirm' ? 'Your signature counts. Thank you.' : 'Your signature has been removed.'), r.slug && h('a', { href: '/?campaign=' + r.slug }, r.title))) }) }, label)))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Petition Hall', screens, load: async () => { const s = await api('/settings'); return { title: s.organiser, ...s } } })
guard(async () => (q.has('campaigns') ? listPage() : q.has('campaign') ? campaignPage(q.get('campaign')) : q.has('confirm') ? tokenPage('confirm', q.get('confirm')) : q.has('remove') ? tokenPage('remove', q.get('remove')) : app.show()))()
