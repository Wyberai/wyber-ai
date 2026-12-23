import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, money, toCents, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const today = () => new Date().toLocaleDateString('en-CA')
const STAGES = [['intake', 'Intake'], ['active', 'Active'], ['hearing', 'Hearing'], ['closed', 'Closed']]
const due = (d) => badge(d, d < today() ? 'bad' : (Date.parse(d) - Date.parse(today())) / 864e5 <= 7 ? 'warn' : '')

async function openMatter(state, n) {
  const [m, people] = await Promise.all([api('/matters/' + n), api('/people')])
  const again = async () => { d.close(); await state.show(); await openMatter(state, n) }
  const patch = (body) => guard(async () => { try { await api('/matters/' + n, 'PATCH', body) } finally { await again() } })()
  const pick = (name, options, value, key) => { const s = select(name, options, value); s.addEventListener('change', () => patch({ [key]: s.value })); return s }
  const open = m.stage !== 'closed'
  const d = dialog(`#${m.n} ${m.title}`, h('div', { class: 'stack' },
    h('p', {}, `${m.client}${m.other_party ? ' v. ' + m.other_party : ''} · ${m.area} · ${cash(m.rate)}/hour`),
    !!m.conflict_note && h('p', { class: 'muted' }, 'Conflict cleared: ' + m.conflict_note),
    h('div', { class: 'row' }, field('Stage', pick('stage', STAGES, m.stage, 'stage')), field('Lawyer', pick('lawyer', [['', 'Unassigned'], ...people.map((p) => [p.id, p.name])], m.lawyer_id ?? '', 'lawyerId'))),
    h('h3', {}, 'Deadlines'), table(['Date', 'What', 'Type', ''], m.deadlines.map((x) => tr([x.doneAt ? x.date : due(x.date), x.title, x.kind, x.doneAt ? badge('done' + (x.doneBy ? ' · ' + x.doneBy : ''), 'good') : h('button', { onclick: guard(async () => { await api(`/deadlines/${x.id}/done`, 'POST', {}); await again() }) }, 'Done')])), 'None.'),
    open && form([h('div', { class: 'row' }, field('What is due', input('title', { required: true })), field('Date', input('date', { type: 'date', required: true })), field('Type', select('kind', [['court', 'Court'], ['filing', 'Filing'], ['internal', 'Internal']], 'filing')))], 'Add deadline', async (v) => { await api(`/matters/${n}/deadlines`, 'POST', v); await again() }),
    h('h3', {}, 'Time'), table(['Date', 'Who', 'Work', 'Hours', ''], m.time.map((t) => tr([t.date, t.name, t.note, (t.minutes / 60).toFixed(1), t.billId ? badge('billed') : h('button', { class: 'ghost', onclick: guard(async () => { await api('/time/' + t.id, 'DELETE'); await again() }) }, 'Delete')])), 'No time yet.'),
    open && form([h('div', { class: 'row' }, field('Minutes', input('minutes', { type: 'number', min: 1, required: true })), field('What you did', input('note', { required: true })), field('Date', input('date', { type: 'date', value: today(), max: today() })))], 'Record time', async (v) => { await api(`/matters/${n}/time`, 'POST', { ...v, minutes: Number(v.minutes) }); await again() }),
    state.me.role === 'owner' && m.time.some((t) => !t.billId) && h('button', { class: 'primary', onclick: guard(async () => { const b = await api(`/matters/${n}/bill`, 'POST', {}); toast(`Bill ${b.number}: ${cash(b.total)}`); await again() }) }, 'Bill the unbilled time'),
    h('h3', {}, 'File notes'), m.notes.map((x) => h('p', { class: 'card' }, h('small', { class: 'muted' }, `${x.who} · ${when(x.at)}`), h('br'), x.body)),
    form([h('textarea', { name: 'body', rows: 3, required: true, 'aria-label': 'Note' })], 'Add note', async (v) => { await api(`/matters/${n}/notes`, 'POST', v); await again() })))
}

function newMatter(state) {
  const warn = h('p', { class: 'card', hidden: true, role: 'alert' })
  const note = field('Why the firm may act', h('textarea', { name: 'conflictNote', rows: 2 }))
  note.hidden = true
  const check = guard(async () => {
    const found = await api(`/conflicts?client=${encodeURIComponent(client.value)}&other=${encodeURIComponent(other.value)}`)
    warn.hidden = note.hidden = !found.length
    warn.textContent = 'Possible conflict: ' + found.map((f) => `#${f.n} ${f.title} (${f.name} was ${f.side})`).join('; ')
  })
  const client = input('client', { required: true, onchange: check }), other = input('other', { onchange: check })
  const d = dialog('New matter', form([field('Title', input('title', { required: true })), field('Client', client), field('Other party', other), warn, note, field('Practice area', input('area', { required: true })), field(`Hourly rate (${currency})`, input('rate', { type: 'number', value: state.data.rate / 100 })), field('Lawyer', select('lawyerId', [['', 'Unassigned'], ...state.data.people.map((p) => [p.id, p.name])], state.me.id))], 'Open matter', async (v) => { await api('/matters', 'POST', { ...v, rate: toCents(v.rate) }); d.close(); await state.show() }))
}

const screens = {
  board: { label: 'Matters', async render(state) {
    const rows = await api('/matters')
    const card = (m) => h('button', { class: 'file', onclick: guard(() => openMatter(state, m.n)) }, h('small', {}, `#${m.n} · ${m.area}`), h('b', {}, m.title), h('span', {}, m.client), h('span', { class: 'row' }, m.nextDate && due(m.nextDate), m.unbilled > 0 && badge(cash(m.unbilled)), h('small', { class: 'muted' }, m.lawyer ?? 'Unassigned')))
    return [head('Matters', h('button', { class: 'primary', onclick: () => newMatter(state) }, 'New matter')), h('div', { class: 'shelves' }, STAGES.map(([key, label]) => { const here = rows.filter((m) => m.stage === key); return h('section', {}, h('h3', {}, `${label} · ${here.length}`), here.map(card)) }))]
  } },
  diary: { label: 'Deadlines', async render(state) {
    const rows = await api('/deadlines')
    return [head('Deadlines'), h('p', { class: 'muted' }, 'Everything open in the next 30 days, including anything overdue.'), table(['Date', 'What', 'Type', 'Matter', 'Client', 'Lawyer'], rows.map((x) => tr([due(x.date), x.title, x.kind, `#${x.matter} ${x.matterTitle}`, x.client, x.lawyer ?? '—'], guard(() => openMatter(state, x.matter)))), 'Nothing due.')]
  } },
  money: { label: 'Billing', owner: true, async render(state) {
    const r = await api('/report')
    return [head('Billing'), h('div', { class: 'stats' }, stat('Open matters', r.open), stat('Unbilled time', cash(r.unbilled)), stat('Owed to the firm', cash(r.owed)), stat('Collected', cash(r.collected))),
      table(['Bill', 'Date', 'Client', 'Matter', 'Total', ''], r.bills.map((b) => tr([b.number, b.date, b.client, b.title, cash(b.total), b.paid ? badge('paid ' + b.paid, 'good') : h('button', { onclick: guard(async () => { await api(`/bills/${b.id}/paid`, 'POST', {}); await state.show() }) }, 'Mark paid')])), 'No bills yet.'),
      h('div', { class: 'split' }, bars('Hours, last 30 days', r.hoursByPerson), bars('Open matters by area', r.byArea))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Firm'), form([field('Name', input('firm', { value: state.data.firm, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 })), field('Usual hourly rate, in cents', input('rate', { type: 'number', value: state.data.rate }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const { show } = shell({ root, appName: 'Caseboard', nav: 'side', screens, load: async () => { const [s, people] = await Promise.all([api('/settings'), api('/people')]); currency = s.currency; return { title: s.firm, ...s, people } } })
guard(show)()
