import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', month = new Date().toLocaleDateString('en-CA').slice(0, 7)
const cash = (c) => money(c, currency)
const STAGES = ['pitched', 'writing', 'editing', 'published']
const tone = { pitched: 'warn', writing: '', editing: 'warn', published: 'good' }
const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const area = (name, rows, value = '') => h('textarea', { name, rows, required: true }, value)

async function open(state, id) {
  const s = await api('/stories/' + id)
  const writers = await api('/writers')
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const send = async (what, body) => { await api(`/stories/${id}/${what}`, 'POST', body); await again() }
  const d = dialog(s.title, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(s.stage, tone[s.stage]), h('span', {}, `${s.section}${s.writer ? ' · ' + s.writer : ''}${s.words ? ' · ' + s.words + ' words' : ''}${s.due ? ' · due ' + s.due : ''}`), s.over && badge(`${s.draftWords} words filed`, 'bad')), h('p', {}, s.angle),
    s.stage === 'pitched' && boss && (writers.length ? form([field('Writer', select('writerId', writers.map((w) => [w.id, w.name]), s.writer_id ?? writers[0].id)), h('div', { class: 'row' }, field('Words', input('words', { type: 'number', value: 900 })), field('Fee', input('fee', { type: 'number', step: '0.01', value: 150 })), field('Deadline', input('due', { type: 'date', value: later(14), min: later(0) })))], 'Commission', (v) => send('commission', { ...v, words: Number(v.words), fee: toCents(v.fee) })) : h('p', {}, 'Add a writer to commission this.')),
    s.stage !== 'published' && form([field('Publish on', input('publish', { type: 'date', value: s.publish ?? '' }))], 'Put on the calendar', (v) => send('schedule', v)),
    ['writing', 'editing'].includes(s.stage) && form([field(s.drafts.length ? 'Edit the latest draft' : 'Draft', area('body', 10, s.drafts[0]?.body ?? ''))], 'Save as new version', (v) => send('draft', v)),
    s.stage === 'editing' && [form([field('Send back with a note', area('note', 2))], 'Send back', (v) => send('back', v)), form([field('Published link, optional', input('url', { type: 'url' }))], 'Pass for publication', (v) => send('publish', v))],
    !!s.url && h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, 'Read it'),
    s.drafts.length > 0 && [h('h3', {}, 'Versions'), s.drafts.map((x) => h('details', {}, h('summary', {}, `Version ${x.n} · ${x.words} words · ${x.who}, ${when(x.at)}`), h('p', { class: 'pre' }, x.body)))],
    h('h3', {}, 'Notes'), h('ul', {}, s.notes.map((n) => h('li', {}, n.note, h('small', { class: 'muted' }, ` — ${n.who}${n.shared ? ', sent to writer' : ''}, ${when(n.at)}`)))), form([field('Desk note, not shown to the writer', input('note', { required: true }))], 'Add note', (v) => send('note', v))))
}

const screens = {
  board: { label: 'Board', async render(state) {
    const rows = await api('/stories')
    const add = () => { const d = dialog('New pitch', form([field('Headline', input('title', { required: true })), field('Section', select('section', state.data.sections.split(',').map((x) => [x, x]), state.data.sections.split(',')[0])), field('The angle', area('angle', 4))], 'Add pitch', async (v) => { await api('/stories', 'POST', v); d.close(); await state.show() })) }
    return [head('Board', h('button', { class: 'primary', onclick: add }, 'New pitch')), h('div', { class: 'columns' }, STAGES.map((st) => h('section', {}, h('h3', {}, st), rows.filter((s) => s.stage === st).slice(st === 'published' ? -8 : 0).map((s) => h('button', { class: 'cue ' + s.section.toLowerCase(), onclick: guard(() => open(state, s.id)) }, h('small', {}, s.section), h('b', {}, s.title), h('span', {}, s.writer ?? 'unassigned'), s.late && badge('late', 'bad'), s.over && badge('over length', 'warn'), !!s.publish && h('small', {}, '→ ' + s.publish))))))]
  } },
  calendar: { label: 'Calendar', async render(state) {
    const rows = await api('/stories')
    const [y, m] = month.split('-').map(Number)
    const days = new Date(y, m, 0).getDate(), lead = (new Date(y, m - 1, 1).getDay() + 6) % 7
    const step = (n) => () => { month = new Date(y, m - 1 + n, 15).toLocaleDateString('en-CA').slice(0, 7); state.show() }
    return [head('Calendar', h('button', { onclick: step(-1), 'aria-label': 'Previous month' }, '‹'), h('b', {}, new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), h('button', { onclick: step(1), 'aria-label': 'Next month' }, '›')), h('div', { class: 'month' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => h('small', {}, x)), Array.from({ length: lead }, () => h('div')), Array.from({ length: days }, (_, i) => { const date = `${month}-${String(i + 1).padStart(2, '0')}`; return h('div', { class: 'cell' }, h('span', {}, i + 1), rows.filter((s) => s.publish === date).map((s) => h('button', { class: 'ev ' + s.stage, onclick: guard(() => open(state, s.id)) }, s.title))) }))]
  } },
  writers: { label: 'Writers', async render(state) {
    const rows = await api('/writers')
    const boss = state.me.role === 'owner'
    return [head('Writers'), table(['Name', 'Email', 'Open', 'Owed', 'Paid', ''], rows.map((w) => tr([w.name, w.email, w.open, cash(w.owed), cash(w.paid), h('span', { class: 'row' }, h('a', { href: '/?writer=' + w.token, target: '_blank' }, 'Their desk'), boss && w.owed > 0 && h('button', { onclick: guard(async () => { if (!confirm(`Mark ${cash(w.owed)} paid to ${w.name}?`)) return; await api(`/writers/${w.id}/pay`, 'POST', {}); await state.show() }) }, 'Mark paid'))])), 'No writers yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Add writer', async (v) => { await api('/writers', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Publication'), form([field('Name', input('title', { value: state.data.title, required: true })), field('Sections, comma separated', input('sections', { value: state.data.sections, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function writerDesk(token) {
  const w = await api('/public/writer/' + token)
  currency = w.currency
  const send = async (body) => { await api('/public/writer/' + token, 'POST', body); toast('Sent'); await writerDesk(token) }
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, w.title), h('h1', {}, w.name), w.stories.map((s) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, badge(s.stage, tone[s.stage]), h('b', {}, s.title)), s.words > 0 && h('p', {}, `${s.words} words by ${s.due} · ${cash(s.fee)}${s.paid ? ' · paid' : ''}`), s.notes.map((n) => h('blockquote', {}, n.note)), ['writing', 'editing'].includes(s.stage) && form([field('Your copy', area('body', 10, s.draft))], 'File', (v) => send({ story: s.id, body: v.body })))), h('details', { class: 'card' }, h('summary', {}, 'Pitch an idea'), form([field('Headline', input('title', { required: true })), field('Section', select('section', w.sections.map((x) => [x, x]), w.sections[0])), field('The angle', area('angle', 4))], 'Send pitch', (v) => send({ pitch: v })))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Cueboard', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { ...s } } })
guard(() => (q.has('writer') ? writerDesk(q.get('writer')) : app.show()))()
