import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD', date = new Date().toLocaleDateString('en-CA')
const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const mins = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b }
const plus = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA') }
const nice = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

function editShift(state, s, preset = {}) {
  const v = s ?? { date, start: 540, finish: 1020, unpaid: 30, stationId: state.data.stations[0].id, userId: '', ...preset }
  const d = dialog(s ? 'Edit shift' : 'New shift', h('div', { class: 'stack' }, form([field('Date', input('date', { type: 'date', required: true, value: v.date })), h('div', { class: 'row' }, field('Start', input('start', { type: 'time', required: true, value: clock(v.start) })), field('Finish', input('finish', { type: 'time', required: true, value: clock(v.finish) })), field('Unpaid break (min)', input('unpaid', { type: 'number', min: 0, value: v.unpaid }))), field('Station', select('stationId', state.data.stations.map((x) => [x.id, x.name]), v.stationId)), field('Who', select('userId', [['', 'Open shift'], ...state.data.people.map((p) => [p.id, p.name])], v.userId ?? ''))], 'Save shift', async (f) => {
    const start = mins(f.start), end = mins(f.finish)
    await api('/shifts' + (s ? '/' + s.id : ''), s ? 'PATCH' : 'POST', { ...f, start, finish: end <= start ? end + 1440 : end, unpaid: Number(f.unpaid) })
    d.close(); await state.show()
  }), s && h('button', { class: 'ghost', onclick: guard(async () => { await api('/shifts/' + s.id, 'DELETE'); d.close(); await state.show() }) }, 'Delete shift')))
}

function card(state, s) {
  const boss = state.me.role === 'owner', mine = s.userId === state.me.id, today = new Date().toLocaleDateString('en-CA')
  const post = (path, body = {}) => guard(async (e) => { e.stopPropagation(); await api(`/shifts/${s.id}/${path}`, 'POST', body); await state.show() })
  return h('div', { class: 'shift' + (s.published ? '' : ' draft') + (s.userId ? '' : ' open'), style: `--station:${s.color}`, tabindex: boss ? 0 : null, onclick: boss ? () => editShift(state, s) : null },
    h('b', {}, `${clock(s.start)}–${clock(s.finish)}`), h('span', {}, s.name ?? 'Open'), h('small', {}, s.station),
    s.offered ? badge('offered', 'warn') : null, s.clockIn ? badge(s.clockOut ? 'worked' : 'on shift', 'good') : null,
    !!s.wantedBy && h('span', { class: 'row' }, badge(`${s.wantedName} asks`, 'warn'), boss && h('button', { onclick: post('settle', { approve: true }) }, 'Yes'), boss && h('button', { onclick: post('settle', { approve: false }) }, 'No')),
    !boss && !mine && (!s.userId || s.offered) && !s.wantedBy && s.date >= today && h('button', { onclick: post('want') }, 'Ask for it'),
    mine && s.date >= today && !!s.published && h('button', { class: 'ghost', onclick: post('offer') }, s.offered ? 'Keep it' : 'Offer up'),
    mine && s.date === today && !s.clockOut && h('button', { class: 'primary', onclick: post('punch') }, s.clockIn ? 'Clock out' : 'Clock in'))
}

const screens = {
  rota: { label: 'Rota', async render(state) {
    const w = await api('/week?date=' + date)
    const boss = state.me.role === 'owner'
    const go = (n) => () => { date = plus(w.from, n); state.show() }
    const drafts = w.shifts.filter((s) => !s.published).length
    return [head(`Week of ${nice(w.from)}`, h('button', { onclick: go(-7), 'aria-label': 'Previous week' }, '←'), h('button', { onclick: go(7), 'aria-label': 'Next week' }, '→'),
      boss && h('button', { onclick: guard(async () => { const r = await api('/copy', 'POST', { from: plus(w.from, -7), to: w.from }); toast(`${r.count} shifts copied, ${r.open} left open`); await state.show() }) }, 'Copy last week'),
      boss && h('button', { onclick: () => editShift(state) }, 'New shift'),
      boss && drafts > 0 && h('button', { class: 'primary', onclick: guard(async () => { await api('/publish', 'POST', { date: w.from }); toast('Published'); await state.show() }) }, `Publish ${drafts}`)),
      boss && h('div', { class: 'stats' }, stat('Wage cost', money(w.cost, currency)), stat('Hours', w.totals.reduce((n, t) => n + t.hours, 0)), stat('Open shifts', w.shifts.filter((s) => !s.userId).length)),
      h('div', { class: 'week' }, Array.from({ length: 7 }, (_, i) => { const d = plus(w.from, i); return h('section', {}, h('h3', {}, nice(d)), w.shifts.filter((s) => s.date === d).map((s) => card(state, s)), boss && h('button', { class: 'add ghost', 'aria-label': 'Add shift on ' + nice(d), onclick: () => editShift(state, null, { date: d }) }, '+')) })),
      h('div', { class: 'row' }, w.totals.filter((t) => t.hours).map((t) => badge(`${t.name}: ${t.hours}h of ${t.maxHours}`)))]
  } },
  leave: { label: 'Leave', async render(state) {
    const rows = await api('/leave')
    const ask = () => { const d = dialog('Ask for leave', form([field('First day', input('first', { type: 'date', required: true })), field('Last day', input('last', { type: 'date', required: true })), field('Note', input('note'))], 'Send request', async (v) => { await api('/leave', 'POST', v); d.close(); await state.show() })) }
    const set = (id, status) => guard(async () => { await api('/leave/' + id, 'PATCH', { status }); await state.show() })
    return [head('Leave', h('button', { class: 'primary', onclick: ask }, 'Ask for leave')), table(['Who', 'From', 'To', 'Note', 'Status', ''], rows.map((l) => tr([l.name, l.first, l.last, l.note, badge(l.status, l.status === 'approved' ? 'good' : l.status === 'declined' ? 'bad' : 'warn'), state.me.role === 'owner' && l.status === 'asked' && h('span', { class: 'row' }, h('button', { onclick: set(l.id, 'approved') }, 'Approve'), h('button', { onclick: set(l.id, 'declined') }, 'Decline'))])), 'No leave requested.')]
  } },
  team: { label: 'Team', owner: true, async render(state) {
    const w = await api('/week?date=' + date)
    const edit = (t) => { const d = dialog(t.name, form([field(`Hourly rate (${currency})`, input('rate', { type: 'number', step: '0.01', required: true })), field('Most hours a week', input('maxHours', { type: 'number', value: t.maxHours, required: true }))], 'Save', async (v) => { await api('/profiles/' + t.id, 'PATCH', { rate: toCents(v.rate), maxHours: Number(v.maxHours) }); d.close(); await state.show() })) }
    return [head('Team'), h('p', { class: 'muted' }, 'Set each person’s pay rate and weekly limit. Add people under Settings.'), table(['Name', 'This week', 'Limit', 'Cost'], w.totals.map((t) => tr([t.name, t.hours + 'h', t.maxHours + 'h', money(t.cost, currency)], () => edit(t))), '')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' },
      h('div', { class: 'card stack' }, h('h2', {}, 'Business'), form([field('Name', input('business', { value: state.data.business, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })),
      h('div', { class: 'card stack' }, h('h2', {}, 'Stations'), state.data.stations.map((s) => h('div', { class: 'row' }, h('i', { class: 'dot', style: `--station:${s.color}` }), s.name)), form([field('Name', input('name', { required: true })), field('Colour', input('color', { type: 'color', value: '#2f9e44' }))], 'Add station', async (v) => { await api('/stations', 'POST', v); await state.show() })),
      await adminCards(state.show))]
  } },
}

const { show } = shell({ root, appName: 'Rosterly', screens, load: async () => { const [s, stations, people] = await Promise.all([api('/settings'), api('/stations'), api('/people')]); currency = s.currency; return { title: s.business, ...s, stations, people } } })
guard(show)()
