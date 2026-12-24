import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const PRIORITY = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['urgent', 'Urgent']]
const STATUS = [['new', 'New'], ['open', 'Open'], ['waiting', 'Waiting on customer'], ['solved', 'Solved'], ['closed', 'Closed']]
const tone = { new: 'warn', open: 'warn', solved: 'good' }
let filter = 'unsolved'

const bubbles = (messages) => h('div', { class: 'thread' }, messages.map((m) => h('div', { class: 'msg ' + m.kind }, h('div', { class: 'muted' }, `${m.author}${m.kind === 'note' ? ' · private note' : ''} · ${when(m.at)}`), m.body)))
const target = (t) => (t.solved ? badge(t.solveLate ? 'solved late' : 'solved in time', t.solveLate ? 'bad' : 'good')
  : !t.firstReply ? badge(t.firstLate ? 'reply overdue' : 'reply by ' + when(t.firstDue), t.firstLate ? 'bad' : '')
  : badge(t.solveLate ? 'solve overdue' : 'solve by ' + when(t.solveDue), t.solveLate ? 'bad' : ''))

function newTicket(state) {
  const d = dialog('New ticket', form([field('Customer name', input('name', { required: true })), field('Customer email', input('email', { type: 'email', required: true })), field('Subject', input('subject', { required: true })), field('Priority', select('priority', PRIORITY, 'normal')), field('Topic', input('topic')), field('What they said', h('textarea', { name: 'message', rows: 4, required: true }))], 'Open ticket', async (v) => { await api('/tickets', 'POST', v); d.close(); await state.show() }))
}

async function openTicket(state, number) {
  const [t, people, canned] = await Promise.all([api('/tickets/' + number), api('/people'), api('/replies')])
  const again = async () => { d.close(); await state.show(); await openTicket(state, number) }
  const change = guard(async (body) => { await api('/tickets/' + number, 'PATCH', body); await again() })
  const pick = (name, options, value, onchange) => { const s = select(name, options, value); s.addEventListener('change', () => onchange(s.value)); return s }
  const box = h('textarea', { name: 'body', rows: 4, required: true, 'aria-label': 'Reply', placeholder: 'Write a reply…' })
  const d = dialog(`#${t.number} ${t.subject}`, h('div', { class: 'stack' },
    h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${t.name} · ${t.email} · ${t.topic}`), target(t)),
    h('div', { class: 'row' }, field('Status', pick('status', STATUS, t.status, (v) => change({ status: v }))), field('Priority', pick('priority', PRIORITY, t.priority, (v) => change({ priority: v }))), field('Assigned to', pick('assignee', [['', 'No one'], ...people.map((p) => [p.id, p.name])], t.assignee ?? '', (v) => change({ assignee: v })))),
    bubbles(t.messages),
    !!t.rating && h('p', {}, `Customer rated this ${t.rating}/5. ${t.ratingNote}`),
    t.status !== 'closed' && form([
      canned.length > 0 && pick('canned', [['', 'Insert a saved reply…'], ...canned.map((c) => [c.body, c.title])], '', (v) => { if (v) box.value = v }),
      box,
      h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'note' }), 'Private note (the customer does not see it)'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'solve' }), 'Mark solved'),
    ], 'Send', async (v) => { await api(`/tickets/${number}/reply`, 'POST', { body: v.body, note: !!v.note, status: v.solve ? 'solved' : undefined }); await again() })))
}

const screens = {
  tickets: { label: 'Tickets', async render(state) {
    const all = await api('/tickets')
    const views = { unsolved: (t) => !['solved', 'closed'].includes(t.status), mine: (t) => t.assignee === state.me.id && !['solved', 'closed'].includes(t.status), unassigned: (t) => !t.assignee && !['solved', 'closed'].includes(t.status), overdue: (t) => !t.solved && (t.solveLate || (!t.firstReply && t.firstLate)), solved: (t) => ['solved', 'closed'].includes(t.status) }
    const list = h('div')
    const draw = (q = '') => list.replaceChildren(table(['#', 'Subject', 'From', 'Status', 'Priority', 'Who', 'Target'], all.filter(views[filter]).filter((t) => `${t.number} ${t.subject} ${t.name} ${t.email}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.solveDue - b.solveDue).map((t) => tr([t.number, t.subject, t.name, badge(t.status, tone[t.status]), t.priority, t.assigneeName ?? '—', target(t)], guard(() => openTicket(state, t.number)))), 'Nothing in this view.'))
    draw()
    return [head('Tickets', h('a', { href: '/?help', target: '_blank' }, 'Customer help page'), h('button', { class: 'primary', onclick: () => newTicket(state) }, 'New ticket')),
      h('div', { class: 'row' }, Object.keys(views).map((v) => h('button', { class: filter === v ? 'primary' : '', onclick: () => { filter = v; state.show() } }, `${v} (${all.filter(views[v]).length})`))),
      h('input', { type: 'search', placeholder: 'Search tickets', 'aria-label': 'Search tickets', oninput: (e) => draw(e.target.value) }), list]
  } },
  library: { label: 'Articles and replies', async render(state) {
    const [articles, canned] = await Promise.all([api('/articles'), api('/replies')])
    const edit = (a) => {
      const d = dialog(a ? 'Edit article' : 'New article', form([field('Title', input('title', { required: true, value: a?.title })), field('Text', h('textarea', { name: 'body', rows: 10, required: true }, a?.body ?? '')), field('Visible to customers', select('published', [['true', 'Yes'], ['false', 'Draft']], String(a ? !!a.published : true)))], 'Save', async (v) => { await api('/articles' + (a ? '/' + a.id : ''), a ? 'PATCH' : 'POST', v); d.close(); await state.show() }))
    }
    const newReply = () => { const d = dialog('New saved reply', form([field('Name', input('title', { required: true })), field('Text', h('textarea', { name: 'body', rows: 6, required: true }))], 'Save', async (v) => { await api('/replies', 'POST', v); d.close(); await state.show() })) }
    const remove = (path) => state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async (e) => { e.stopPropagation(); if (!confirm('Delete this?')) return; await api(path, 'DELETE'); await state.show() }) }, 'Delete')
    return [head('Help articles', h('button', { class: 'primary', onclick: () => edit() }, 'New article')), table(['Title', 'Shown', 'Views', ''], articles.map((a) => tr([a.title, a.published ? 'Yes' : 'Draft', a.views, remove('/articles/' + a.id)], () => edit(a))), 'Write your first article.'),
      head('Saved replies', h('button', { onclick: newReply }, 'New reply')), table(['Name', 'Text', ''], canned.map((c) => tr([c.title, c.body.slice(0, 70), remove('/replies/' + c.id)])), 'No saved replies.')]
  } },
  reports: { label: 'Reports', async render() {
    const r = await api('/report')
    const or = (v, unit = '') => (v == null ? '—' : v + unit)
    return [head('Reports'), h('div', { class: 'stats' }, stat('Open', r.open), stat('Solved', r.solved), stat('Hours to first reply', or(r.firstReplyHours)), stat('Hours to solve', or(r.solveHours)), stat('Replied on time', or(r.onTime, '%')), stat('Rating', or(r.rating, ' / 5'))),
      h('div', { class: 'split' }, bars('By topic', r.byTopic), bars('By person', r.byAgent), bars('By priority', r.byPriority))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Your business'), form([field('Name shown to customers', input('business', { value: state.data.business, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

// ── Customer pages ──
async function helpPage() {
  const results = h('div', { class: 'stack' })
  const search = guard(async (q) => {
    const r = await api('/public/help?q=' + encodeURIComponent(q))
    document.title = r.business + ' help'
    results.replaceChildren(...(r.articles.length ? r.articles.map((a) => h('button', { class: 'article', onclick: guard(async () => { const full = await api('/public/help/' + a.id); dialog(full.title, h('p', { style: 'white-space:pre-wrap' }, full.body)) }) }, h('b', {}, a.title), h('div', { class: 'muted' }, a.summary))) : [h('p', { class: 'muted' }, 'No article matches. Send us a message below.')]))
  })
  const send = h('div', { class: 'card stack' }, h('h2', {}, 'Still stuck? Write to us'), form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Subject', input('subject', { required: true })), field('How can we help?', h('textarea', { name: 'message', rows: 5, required: true }))], 'Send', async (v) => { const r = await api('/public/tickets', 'POST', v); location.href = '/?ticket=' + r.token }))
  swap(root, h('div', { class: 'page stack' }, h('div', { class: 'hero' }, h('h1', {}, 'How can we help?'), h('input', { type: 'search', placeholder: 'Search help articles', 'aria-label': 'Search help articles', oninput: (e) => search(e.target.value) })), results, send))
  await search('')
}

async function tracking(token) {
  const t = await api('/public/tickets/' + token)
  const post = guard(async (body) => { await api('/public/tickets/' + token, 'POST', body); await tracking(token) })
  swap(root, h('div', { class: 'page stack' }, h('div', { class: 'row between' }, h('h1', {}, `#${t.number} ${t.subject}`), badge(t.status, tone[t.status])), bubbles(t.messages),
    ['solved', 'closed'].includes(t.status) && h('div', { class: 'card stack' }, h('h2', {}, t.rating ? `Thank you. You rated us ${t.rating}/5.` : 'How did we do?'), !t.rating && h('div', { class: 'row stars' }, [1, 2, 3, 4, 5].map((n) => h('button', { 'aria-label': `${n} of 5`, onclick: () => post({ rating: n }) }, '★')))),
    t.status !== 'closed' && form([h('textarea', { name: 'body', rows: 4, required: true, 'aria-label': 'Your reply', placeholder: 'Add a reply' })], 'Send reply', async (v) => { await api('/public/tickets/' + token, 'POST', v); await tracking(token) }),
    h('a', { href: '/?help' }, 'Help articles')))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Deskwise', nav: 'side', screens, load: async () => { const s = await api('/settings'); return { title: s.business, business: s.business } } })
guard(() => (q.has('ticket') ? tracking(q.get('ticket')) : q.has('help') ? helpPage() : show()))()
