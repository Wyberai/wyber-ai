import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, when, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { critical: 'bad', high: 'bad', medium: 'warn', low: '', verified: 'good', accepted: 'warn' }
let show = 'open'
const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const scale = (name) => select(name, [1, 2, 3, 4, 5].map((n) => [n, n]), '3')

async function open(state, n) {
  const [f, people] = await Promise.all([api('/findings/' + n), api('/people')])
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const step = async (body) => { await api(`/findings/${n}/step`, 'POST', body); await again() }
  const boss = state.me.role === 'owner', mine = boss || f.owner_id === state.me.id
  const who = select('ownerId', [['', 'No one'], ...people.map((p) => [p.id, p.name])], f.owner_id ?? '')
  who.addEventListener('change', guard(async () => { if (who.value) { await api(`/findings/${n}/assign`, 'POST', { ownerId: who.value }); await again() } }))
  const d = dialog(`F-${f.n} ${f.title}`, h('div', { class: 'stack' },
    h('div', { class: 'row' }, badge(f.severity, tone[f.severity]), badge(f.status, tone[f.status]), !!f.overdue && badge('overdue', 'bad'), !!f.lapsed && badge('acceptance lapsed', 'bad')),
    h('p', { class: 'muted' }, `${f.audit} · ${f.standard} ${f.control} · likelihood ${f.likelihood} × impact ${f.impact} · due ${f.due}`), !!f.detail && h('p', {}, f.detail), !!f.plan && h('p', {}, h('b', {}, 'Plan: '), f.plan),
    boss && !['verified', 'accepted'].includes(f.status) ? field('Owner', who) : h('p', {}, 'Owner: ' + (f.owner ?? 'no one')),
    h('h3', {}, 'Evidence'), f.evidence.map((e) => h('div', { class: 'card' }, h('small', { class: 'muted' }, `${e.who} · ${when(e.at)}`), h('p', {}, e.note), !!e.link && h('a', { href: e.link, target: '_blank', rel: 'noopener noreferrer' }, e.link))),
    mine && f.status !== 'verified' && form([field('What this shows', input('note', { required: true })), field('Link to the file or ticket', input('link', { type: 'url' }))], 'Attach evidence', async (v) => { await api(`/findings/${n}/evidence`, 'POST', v); await again() }),
    mine && f.status === 'assigned' && form([field('What will you do?', h('textarea', { name: 'plan', rows: 3, required: true }))], 'Start fixing', (v) => step({ action: 'start', plan: v.plan })),
    mine && f.status === 'fixing' && h('button', { class: 'primary', onclick: guard(() => step({ action: 'fixed' })) }, 'Mark as fixed'),
    boss && f.status === 'fixed' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => step({ action: 'verify' })) }, 'Verify the fix'), h('button', { onclick: guard(async () => { const reason = prompt('What is still wrong?'); if (reason) await step({ action: 'reject', reason }) }) }, 'Send back')),
    boss && !['verified', 'accepted'].includes(f.status) && h('details', {}, h('summary', {}, 'Accept this risk instead'), form([field('Why', input('reason', { required: true })), field('Until', input('until', { type: 'date', required: true, value: later(180), min: later(1), max: later(365) }))], 'Accept risk', (v) => step({ action: 'accept', ...v }))),
    h('h3', {}, 'History'), h('ol', { class: 'trail' }, f.trail.map((t) => h('li', {}, h('b', {}, t.who), ' ' + t.what, h('small', { class: 'muted' }, ' · ' + when(t.at)))))))
}

const screens = {
  register: { label: 'Findings', async render(state) {
    const [rows, audits] = await Promise.all([api('/findings'), api('/audits')])
    const views = { open: (f) => !['verified', 'accepted'].includes(f.status), mine: (f) => f.owner_id === state.me.id, 'to verify': (f) => f.status === 'fixed', overdue: (f) => f.overdue, closed: (f) => ['verified', 'accepted'].includes(f.status) }
    const add = () => { const d = dialog('Raise a finding', form([field('Audit', select('auditId', audits.map((a) => [a.id, a.name]), audits[0]?.id)), field('Title', input('title', { required: true })), field('Detail', h('textarea', { name: 'detail', rows: 3 })), field('Control reference', input('control')), h('div', { class: 'row' }, field('Likelihood 1–5', scale('likelihood')), field('Impact 1–5', scale('impact')))], 'Raise', async (v) => { await api('/findings', 'POST', { ...v, likelihood: Number(v.likelihood), impact: Number(v.impact) }); d.close(); await state.show() })) }
    return [head('Findings', h('button', { onclick: () => downloadCsv('findings.csv', [['ref', 'title', 'audit', 'control', 'severity', 'status', 'owner', 'due'], ...rows.map((f) => ['F-' + f.n, f.title, f.audit, f.control, f.severity, f.status, f.owner ?? '', f.due])]) }, 'Export CSV'), h('button', { class: 'primary', onclick: add }, 'Raise a finding')),
      h('div', { class: 'row' }, Object.keys(views).map((v) => h('button', { class: show === v ? 'primary' : '', onclick: () => { show = v; state.show() } }, `${v} (${rows.filter(views[v]).length})`))),
      table(['Ref', 'Finding', 'Severity', 'Status', 'Owner', 'Due'], rows.filter(views[show]).map((f) => tr(['F-' + f.n, f.title, badge(f.severity, tone[f.severity]), badge(f.status, tone[f.status]), f.owner ?? '—', badge(f.due, f.overdue ? 'bad' : '')], guard(() => open(state, f.n)))), 'Nothing in this view.')]
  } },
  heat: { label: 'Heat map', async render(state) {
    const r = await api('/report')
    const cells = []
    for (let l = 5; l >= 1; l--) for (let i = 1; i <= 5; i++) {
      const here = r.grid.filter((f) => f.likelihood === l && f.impact === i)
      const s = l * i >= 20 ? 'critical' : l * i >= 12 ? 'high' : l * i >= 6 ? 'medium' : 'low'
      cells.push(h('div', { class: 'heat ' + s, title: `likelihood ${l}, impact ${i}` }, here.map((f) => h('button', { onclick: guard(() => open(state, f.n)) }, 'F-' + f.n))))
    }
    return [head('Heat map'), h('div', { class: 'stats' }, stat('Open', r.open), stat('Overdue', r.overdue), stat('Verified', r.verified), stat('Accepted risks', r.accepted)),
      h('div', { class: 'matrix' }, h('span', { class: 'axis y' }, 'Likelihood →'), h('div', { class: 'grid' }, cells), h('span', { class: 'axis x' }, 'Impact →')), h('div', { class: 'split' }, bars('Open by severity', r.bySeverity), bars('Open by owner', r.byOwner))]
  } },
  audits: { label: 'Audits', async render(state) {
    const rows = await api('/audits')
    const add = () => { const d = dialog('New audit', form([field('Name', input('name', { required: true })), field('Standard', input('standard', { required: true, value: 'ISO 27001' })), field('Date', input('date', { type: 'date', required: true, value: later(0) }))], 'Add', async (v) => { await api('/audits', 'POST', v); d.close(); await state.show() })) }
    return [head('Audits', state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New audit')), table(['Audit', 'Standard', 'Date', 'Findings', 'Verified'], rows.map((a) => tr([a.name, a.standard, a.date, a.findings, a.verified])), 'Add an audit to start.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Organisation'), form([field('Name', input('organisation', { value: state.data.organisation, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Auditrail', nav: 'side', screens, load: async () => { const s = await api('/settings'); return { title: s.organisation, ...s } } })
guard(app.show)()
