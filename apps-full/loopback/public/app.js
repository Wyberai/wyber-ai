import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = ['under review', 'planned', 'building', 'released', 'declined']
const tone = { 'under review': 'warn', planned: '', building: '', released: 'good', declined: 'bad' }
const votes = (n) => (n === 1 ? '1 vote' : n + ' votes')

async function open(state, id) {
  const [i, all] = await Promise.all([api('/ideas/' + id), api('/ideas')])
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const d = dialog(i.title, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(i.stage, tone[i.stage]), h('span', {}, `${votes(i.votes)} · ${cash(i.value)} a month behind it · score ${i.score}`), i.public ? badge('on public board', 'good') : badge('hidden', 'warn')), i.detail && h('p', {}, i.detail),
    form([h('div', { class: 'row' }, field('Stage', select('stage', STAGES.map((s) => [s, s]), i.stage)), field('Effort, 1 to 8', input('effort', { type: 'number', min: 1, max: 8, value: i.effort }))), field('Public reply', h('textarea', { name: 'reply', rows: 3 }, i.reply)), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'public', checked: i.public ? true : null }), 'Show on the public board')], 'Save', async (v) => { await api('/ideas/' + id, 'PATCH', { stage: v.stage, effort: Number(v.effort), reply: v.reply, public: !!v.public && v.public !== 'false' }); toast('Saved'); await again() }),
    h('h3', {}, 'Who asked'), table(['Person', 'Company', 'Monthly', 'Note'], i.voters.map((v) => tr([v.email, v.company ?? '—', v.monthly != null ? cash(v.monthly) : '—', v.note])), 'Nobody yet.'),
    form([h('div', { class: 'row' }, field('Add someone who asked', input('email', { type: 'email', required: true })), field('What they said', input('note')))], 'Add vote', async (v) => { await api(`/ideas/${id}/vote`, 'POST', v); await again() }),
    all.length > 1 && form([field('This is the same as', select('into', all.filter((x) => x.id !== id).map((x) => [x.id, x.title]), ''))], 'Merge into it', async (v) => { await api(`/ideas/${id}/merge`, 'POST', v); d.close(); toast('Merged'); await state.show() })))
}

const card = (state, i) => h('button', { class: 'idea', onclick: guard(() => open(state, i.id)) }, h('span', { class: 'count' }, h('b', {}, i.votes), h('small', {}, i.votes === 1 ? 'vote' : 'votes')), h('span', { class: 'what' }, h('b', {}, i.title), h('small', {}, `${cash(i.value)}/month · effort ${i.effort} · score ${i.score}`)), badge(i.stage, tone[i.stage]))
const addIdea = (state) => () => { const d = dialog('Log feedback', form([field('The idea', input('title', { required: true })), field('Detail', h('textarea', { name: 'detail', rows: 3 })), field('Who asked (email)', input('email', { type: 'email' }))], 'Add', async (v) => { await api('/ideas', 'POST', v); d.close(); await state.show() })) }

const screens = {
  demand: { label: 'Demand', async render(state) {
    const rows = await api('/ideas')
    return [head('Demand', h('a', { href: '/?board', target: '_blank' }, 'Public board'), h('button', { class: 'primary', onclick: addIdea(state) }, 'Log feedback')), h('div', { class: 'list' }, rows.filter((i) => !['released', 'declined'].includes(i.stage)).map((i) => card(state, i))), !rows.length && h('p', { class: 'muted' }, 'Log the first thing someone asked for.')]
  } },
  roadmap: { label: 'Roadmap', async render(state) {
    const rows = await api('/ideas')
    return [head('Roadmap'), h('div', { class: 'lanes' }, STAGES.slice(1, 4).map((s) => h('section', {}, h('h3', {}, s), rows.filter((i) => i.stage === s).map((i) => card(state, i))))), rows.some((i) => i.stage === 'declined') && [h('h2', {}, 'Declined'), rows.filter((i) => i.stage === 'declined').map((i) => card(state, i))]]
  } },
  customers: { label: 'Customers', owner: true, async render(state) {
    const rows = await api('/customers')
    return [head('Customers'), h('p', { class: 'muted' }, 'What each customer pays a month weights their votes.'), table(['Email', 'Company', 'Monthly'], rows.map((c) => tr([c.email, c.company, cash(c.monthly)])), 'No customers yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Email', input('email', { type: 'email', required: true })), field('Company', input('company', { required: true })), field('Monthly value', input('monthly', { type: 'number', step: '0.01', required: true })))], 'Save customer', async (v) => { await api('/customers', 'POST', { ...v, monthly: toCents(v.monthly) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Product'), form([field('Name', input('product', { value: state.data.product, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function publicBoard(given) {
  const b = given ?? await api('/public/board')
  const vote = (i) => () => { const d = dialog(i.title, form([field('Your email', input('email', { type: 'email', required: true, value: localStorage.getItem('loopback-email') ?? '' })), field('Why it matters to you', input('note'))], 'Vote', async (v) => { const r = await api(`/public/ideas/${i.id}/vote`, 'POST', v); localStorage.setItem('loopback-email', v.email); d.close(); toast('Counted'); await publicBoard(r) })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, `What should ${b.product} do next?`), b.ideas.map((i) => h('article', { class: 'card idea' }, h('button', { class: 'count', disabled: ['released', 'declined'].includes(i.stage) ? true : null, onclick: vote(i), 'aria-label': 'Vote for ' + i.title }, h('b', {}, i.votes), h('small', {}, '▲ vote')), h('span', { class: 'what' }, h('b', {}, i.title), h('small', {}, i.detail), !!i.reply && h('em', {}, i.reply)), badge(i.stage, tone[i.stage]))),
    h('details', { class: 'card' }, h('summary', {}, 'Suggest something'), form([field('Your idea', input('title', { required: true })), field('Detail', h('textarea', { name: 'detail', rows: 3 })), field('Your email', input('email', { type: 'email', required: true }))], 'Send', async (v) => { await api('/public/ideas', 'POST', v); toast('Thank you. We read every one.'); await publicBoard() })),
    b.releases.length > 0 && [h('h2', {}, 'Shipped'), b.releases.map((r) => h('article', { class: 'card' }, h('b', {}, r.title), h('small', { class: 'muted' }, ' · ' + when(r.at)), h('p', {}, r.body)))]))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Loopback', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.product, ...s } } })
guard(() => (q.has('board') ? publicBoard() : app.show()))()
