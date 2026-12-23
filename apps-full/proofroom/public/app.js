import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { submitted: 'warn', editing: '', proofing: '', 'at print': 'good', declined: 'bad' }
const area = (name, rows = 4) => h('textarea', { name, rows, required: true })
const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const ext = (href, label) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label)

async function open(state, id) {
  const m = await api('/manuscripts/' + id)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const send = async (what, body) => { await api(`/manuscripts/${id}/${what}`, 'POST', body); await again() }
  const next = m.steps.find((s) => !s.done)
  const d = dialog(m.title, h('div', { class: 'stack' }, h('p', { class: 'muted' }, `${m.author} · ${m.words.toLocaleString()} words · sent ${m.sent}`), h('div', { class: 'row' }, badge(m.stage, tone[m.stage]), !!m.average && h('b', {}, `${m.average} / 5`)), h('p', {}, m.synopsis),
    h('h3', {}, 'Files'), h('ul', {}, m.versions.map((v) => h('li', {}, ext(v.link, 'Version ' + v.n), ` — ${v.note}${v.who ? ', ' + v.who : ''}, ${when(v.at)}`))),
    ['editing', 'proofing'].includes(m.stage) && form([h('div', { class: 'row' }, field('Link to a new version', input('link', { type: 'url', required: true })), field('What changed', input('note', { required: true })))], 'Add version', (v) => send('version', v)),
    m.reads.length > 0 && [h('h3', {}, 'Reader reports'), m.reads.map((r) => h('blockquote', {}, h('b', {}, `${'★'.repeat(r.score)}${'☆'.repeat(5 - r.score)} ${r.name ?? ''}`), h('p', {}, r.report)))],
    m.stage === 'submitted' && h('details', { open: m.mine ? null : true }, h('summary', {}, m.mine ? 'Change your report' : 'Write your report'), form([field('Score, 1 to 5', input('score', { type: 'number', min: 1, max: 5, value: m.mine?.score ?? 3 })), field('Report', h('textarea', { name: 'report', rows: 4, required: true }, m.mine?.report ?? ''))], 'Save report', (v) => send('read', { ...v, score: Number(v.score) }))),
    m.stage === 'submitted' && boss && [h('details', {}, h('summary', {}, 'Accept'), form([field('Publication date', input('publish', { type: 'date', required: true, min: later(151), value: later(240) })), field('Letter to the author', area('letter'))], 'Accept and schedule', (v) => send('decide', { ...v, accept: true }))), h('details', {}, h('summary', {}, 'Decline'), form([field('Letter to the author', area('letter'))], 'Send and decline', (v) => send('decide', { ...v, accept: false })))],
    m.steps.length > 0 && [h('h3', {}, `Production · publishes ${m.publish}`), h('ol', { class: 'spine' }, m.steps.map((s) => h('li', { class: s.done ? 'done' : s.late ? 'late' : '' }, h('span', {}, s.name), h('small', {}, s.done ? 'done ' + s.done : 'by ' + s.due), s === next && h('button', { onclick: guard(() => send('step', { position: s.position })) }, 'Done')))), boss && m.stage !== 'at print' && form([field('Move publication', input('date', { type: 'date', value: m.publish }))], 'Reschedule', (v) => send('publish', v))],
    boss && h('a', { href: '/?ms=' + m.token, target: '_blank' }, 'Author’s page')))
}

const screens = {
  pile: { label: 'Reading pile', async render(state) {
    const rows = (await api('/manuscripts')).filter((m) => m.stage === 'submitted')
    return [head('Reading pile', h('a', { href: '/?submit', target: '_blank' }, 'Submission page')), h('div', { class: 'pile' }, rows.map((m) => h('button', { class: 'sheet', onclick: guard(() => open(state, m.id)) }, h('b', {}, m.title), h('span', {}, m.author), h('small', {}, `${m.words.toLocaleString()} words · ${m.sent}`), h('div', { class: 'row' }, badge(`${m.reads} read`, ''), !!m.read && badge('you', 'good'), !!m.average && badge(m.average + ' / 5', ''), !!m.waiting && badge('overdue reply', 'bad'))))), !rows.length && h('p', { class: 'muted' }, 'Nothing waiting.')]
  } },
  list: { label: 'Books', async render(state) {
    const rows = (await api('/manuscripts')).filter((m) => m.publish).sort((a, b) => a.publish.localeCompare(b.publish))
    return [head('Books in production'), h('div', { class: 'shelf' }, rows.map((m) => h('button', { class: 'book', style: `height:${150 + Math.min(120, m.words / 900)}px`, onclick: guard(() => open(state, m.id)) }, h('b', {}, m.title)))), table(['Publishes', 'Title', 'Author', 'Stage', 'Next step', 'By'], rows.map((m) => tr([m.publish, m.title, m.author, badge(m.stage, tone[m.stage]), m.next?.name ?? '—', m.next ? badge(m.next.due, m.next.late ? 'bad' : '') : ''], guard(() => open(state, m.id)))), 'Accept a manuscript to see it here.')]
  } },
  declined: { label: 'Declined', async render(state) {
    const rows = (await api('/manuscripts')).filter((m) => m.stage === 'declined')
    return [head('Declined'), table(['Title', 'Author', 'Sent'], rows.map((m) => tr([m.title, m.author, m.sent], guard(() => open(state, m.id)))), 'None.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Press'), form([field('Name', input('press', { value: state.data.press, required: true })), field('Open to submissions (yes or no)', input('open', { value: state.data.open, pattern: 'yes|no' })), field('Weeks to reply', input('reply', { type: 'number', value: state.data.reply }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function submitPage() {
  const info = await api('/public/info')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, info.press), h('p', {}, info.open ? `We read everything and reply within ${info.reply} weeks.` : 'Submissions are closed just now.'), !!info.open && h('div', { class: 'card' }, form([field('Title', input('title', { required: true })), field('Your name', input('author', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Word count', input('words', { type: 'number', required: true })), field('Synopsis', area('synopsis', 6)), field('Link to the manuscript', input('link', { type: 'url', required: true }))], 'Send manuscript', async (v) => { await api('/public/submit', 'POST', { ...v, words: Number(v.words) }); swap(root, h('div', { class: 'page' }, h('h1', {}, 'Received'), h('p', {}, 'Check your email for a link to follow it.'))) }))))
}
async function authorPage(token) {
  const m = await api('/public/ms/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, m.press), h('h1', {}, m.title), h('p', {}, `${m.author} · sent ${m.sent}`), badge(m.stage, tone[m.stage]), !!m.publish && h('p', {}, `Publication: ${m.publish}`), !!m.letter && h('blockquote', {}, m.letter), h('ol', { class: 'spine' }, m.steps.map((s) => h('li', { class: s.done ? 'done' : '' }, h('span', {}, s.name), h('small', {}, s.done ? 'done' : 'by ' + s.due)))),
    ['editing', 'proofing'].includes(m.stage) && form([field('Link to your new version', input('link', { type: 'url', required: true })), field('What changed', input('note', { required: true }))], 'Send version', async (v) => { await api('/public/ms/' + token, 'POST', v); toast('Received') })))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Proofroom', screens, load: async () => { const s = await api('/settings'); return { title: s.press, ...s } } })
guard(() => (q.has('ms') ? authorPage(q.get('ms')) : q.has('submit') ? submitPage() : app.show()))()
