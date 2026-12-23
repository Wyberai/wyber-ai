import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', openId = null
const cash = (c) => money(c, currency)
const today = () => new Date().toLocaleDateString('en-CA')
const tone = { researching: '', writing: 'warn', submitted: 'warn', awarded: 'good', declined: 'bad' }
const count = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0)

function edit(state, g) {
  const d = dialog(g ? g.funder : 'New grant', form([field('Funder', input('funder', { required: true, value: g?.funder })), field('Project', input('title', { required: true, value: g?.title })), field(`Amount asked (${currency})`, input('ask', { type: 'number', step: '0.01', required: true, value: g ? g.ask / 100 : '' })), field('Deadline', input('deadline', { type: 'date', required: true, value: g?.deadline })), field('Lead', select('leadId', [['', 'No one'], ...state.data.people.map((p) => [p.id, p.name])], g?.lead_id ?? '')), field('Note', input('note', { value: g?.note }))], 'Save', async (v) => { const r = await api('/grants' + (g ? '/' + g.id : ''), g ? 'PATCH' : 'POST', { ...v, ask: toCents(v.ask) }); d.close(); openId = r.id; await state.show() }))
}

async function application(state) {
  const [g, answers] = await Promise.all([api('/grants/' + openId), api('/answers')])
  const boss = state.me.role === 'owner'
  const writing = ['researching', 'writing'].includes(g.stage)
  const stage = guard(async (body) => { await api(`/grants/${g.id}/stage`, 'POST', body); await state.show() })
  const section = (s) => {
    const area = h('textarea', { rows: 7, 'aria-label': s.question, disabled: writing ? null : true }, s.answer)
    const tally = h('small', {})
    const show = () => { const n = count(area.value); tally.textContent = `${n} / ${s.limitWords} words`; tally.className = n > s.limitWords ? 'over' : 'muted' }
    area.addEventListener('input', show); show()
    const ready = h('input', { type: 'checkbox', checked: s.ready ? true : null, disabled: writing ? null : true })
    const reuse = select('reuse', [['', 'Insert a standard answer…'], ...answers.map((a) => [a.id, a.label])], '')
    reuse.addEventListener('change', () => { const a = answers.find((x) => x.id === reuse.value); if (a) area.value = (area.value + ' ' + a.body).trim(); reuse.value = ''; show() })
    return h('section', { class: 'card stack question' }, h('b', {}, s.question), writing && reuse, area, h('div', { class: 'row between' }, tally, !!s.editedBy && h('small', { class: 'muted' }, 'last edited by ' + s.editedBy), h('label', { class: 'row' }, ready, 'ready'), writing && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/sections/' + s.id, 'PATCH', { answer: area.value, ready: ready.checked, version: s.version }); s.version = r.version; toast('Saved') }) }, 'Save')))
  }
  const award = () => { const d = dialog('Record the award', form([field(`Amount awarded (${currency})`, input('award', { type: 'number', step: '0.01', value: g.ask / 100 })), field('Money must be spent by', input('ends', { type: 'date', required: true }))], 'Save', async (v) => { await api(`/grants/${g.id}/stage`, 'POST', { stage: 'awarded', award: toCents(v.award), ends: v.ends }); d.close(); await state.show() })) }
  return [head(`${g.funder}: ${g.title}`, h('button', { onclick: () => { openId = null; state.show() } }, 'All grants'), h('button', { onclick: () => edit(state, g) }, 'Edit details')),
    h('div', { class: 'row' }, badge(g.stage, tone[g.stage]), h('span', {}, `asking ${cash(g.ask)} · due ${g.deadline} · ${g.lead ?? 'no lead'}`), boss && writing && h('button', { class: 'primary', onclick: () => stage({ stage: 'submitted' }) }, 'Mark submitted'), boss && g.stage === 'submitted' && [h('button', { class: 'primary', onclick: award }, 'Awarded'), h('button', { onclick: () => stage({ stage: 'declined' }) }, 'Declined')]),
    g.sections.map(section),
    writing && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Funder’s question', input('question', { required: true })), field('Word limit', input('limitWords', { type: 'number', value: 200 })))], 'Add question', async (v) => { await api(`/grants/${g.id}/sections`, 'POST', { question: v.question, limitWords: Number(v.limitWords) }); await state.show() })),
    h('h2', {}, 'Budget'), table(['Line', 'Budget', 'Spent', 'Left'], g.budget.map((l) => tr([l.name, cash(l.amount), cash(l.spent), cash(l.amount - l.spent)])), 'No budget lines.'),
    boss && form([h('div', { class: 'row' }, field('Budget line', input('name', { required: true })), field('Amount', input('amount', { type: 'number', step: '0.01', required: true })))], 'Add line', async (v) => { await api(`/grants/${g.id}/budget`, 'POST', { name: v.name, amount: toCents(v.amount) }); await state.show() }),
    g.stage === 'awarded' && [h('h2', {}, 'Spending'), g.budget.length > 0 && form([h('div', { class: 'row' }, field('Line', select('lineId', g.budget.map((l) => [l.id, l.name]), g.budget[0].id)), field('Amount', input('amount', { type: 'number', step: '0.01', required: true })), field('Date', input('date', { type: 'date', value: today() })), field('What for', input('what', { required: true })))], 'Record spend', async (v) => { await api('/spend', 'POST', { ...v, amount: toCents(v.amount) }); await state.show() }),
      table(['Date', 'Line', 'What', 'Amount', 'By'], g.spend.map((s) => tr([s.date, s.line, s.what, cash(s.amount), s.who])), 'Nothing spent yet.'),
      h('h2', {}, 'Reports to the funder'), table(['Report', 'Due', 'Sent'], g.reports.map((r) => tr([r.title, r.due, r.sent ?? (boss ? h('button', { onclick: guard(async () => { await api(`/reports/${r.id}/sent`, 'POST', {}); await state.show() }) }, 'Mark sent') : '—')])), '')]]
}

const screens = {
  grants: { label: 'Grants', async render(state) {
    if (openId) return application(state)
    const rows = await api('/grants')
    return [head('Deadlines', h('button', { class: 'primary', onclick: () => edit(state) }, 'New grant')), h('div', { class: 'timeline' }, rows.map((g) => h('button', { class: 'ticket', onclick: () => { openId = g.id; state.show() } }, h('span', { class: 'date' }, g.deadline), h('span', {}, h('b', {}, g.funder), h('small', { class: 'muted' }, ' ' + g.title)), h('span', {}, cash(g.award || g.ask)), h('span', {}, `${g.ready}/${g.sections} ready`), badge(g.missed ? 'deadline missed' : ['researching', 'writing'].includes(g.stage) ? `${g.days} days` : g.stage, g.missed || g.days < 8 && g.stage === 'writing' ? 'bad' : tone[g.stage])))), !rows.length && h('p', { class: 'muted' }, 'Add the first funder you want to approach.')]
  } },
  money: { label: 'Overview', async render(state) {
    const r = await api('/report')
    return [head('Overview'), h('div', { class: 'stats' }, stat('Waiting on funders', cash(r.inPlay)), stat('Awarded', cash(r.awarded)), stat('Success rate', r.success == null ? '—' : r.success + '%')), h('h2', {}, 'Reports due'), table(['Due', 'Funder', 'Report'], r.due.map((d) => tr([badge(d.due, d.late ? 'bad' : ''), d.funder, d.title], () => { openId = d.grantId; state.go('grants') })), 'None outstanding.')]
  } },
  answers: { label: 'Standard answers', async render(state) {
    const rows = await api('/answers')
    return [head('Standard answers'), rows.map((a) => h('div', { class: 'card stack' }, h('b', {}, a.label), h('p', {}, a.body), h('small', { class: 'muted' }, count(a.body) + ' words'))), h('div', { class: 'card' }, form([field('Label', input('label', { required: true })), field('Answer', h('textarea', { name: 'body', rows: 5, required: true }))], 'Save answer', async (v) => { await api('/answers', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Charity'), form([field('Name', input('charity', { value: state.data.charity, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Grantline', screens, load: async () => { const [s, people] = await Promise.all([api('/settings'), api('/people')]); currency = s.currency; return { title: s.charity, ...s, people } } })
app.state.go = (key) => { const b = [...document.querySelectorAll('nav button, header button')].find((x) => x.textContent === screens[key].label); b?.click() }
guard(app.show)()
