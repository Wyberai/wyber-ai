import { $, h, api, toast, field, input, form } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
// Empty means the office's today, which the server decides.
let date = ''

const screens = {
  floor: { label: 'Floor', async render(state) {
    const f = await api('/floor' + (date ? '?date=' + date : ''))
    date = f.date
    const boss = state.me.role === 'owner'
    const mine = f.desks.find((d) => d.mine)
    const act = (fn) => guard(async () => { await fn(); await state.show() })
    const cols = Math.max(1, ...f.desks.map((d) => d.col))
    const days = Array.from({ length: 8 }, (_, i) => plus(f.today, i))
    return [head('Floor', h('span', { class: 'row' }, days.map((d) => h('button', { class: d === date ? 'primary' : '', onclick: () => { date = d; state.show() } }, new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }))))),
      mine ? h('div', { class: 'card row' }, h('b', {}, `You have desk ${mine.label}`), mine.checked ? badge('checked in', 'good') : date === f.today && h('button', { class: 'primary', onclick: act(() => api(`/bookings/${mine.booking}/checkin`, 'POST', {})) }, 'I’m here'), h('button', { onclick: act(() => api('/bookings/' + mine.booking, 'DELETE')) }, 'Give it up')) : h('p', { class: 'muted' }, `Pick a free desk.${f.myTeam ? ` ${f.myTeam} desks are outlined.` : ''}`),
      h('div', { class: 'plan', style: `--cols:${cols}` }, f.desks.map((d) => h('button', { class: 'desk' + (d.by ? ' taken' : ' free') + (d.mine ? ' mine' : '') + (f.myTeam && d.team === f.myTeam ? ' home' : ''), style: `grid-column:${d.col};grid-row:${d.row}`, disabled: d.by && !(boss || d.mine) ? true : null, title: [d.team, d.kit].filter(Boolean).join(' · '), onclick: d.by ? act(async () => { if (confirm(`Release ${d.by}’s booking of ${d.label}?`)) await api('/bookings/' + d.booking, 'DELETE') }) : act(async () => { await api('/bookings', 'POST', { deskId: d.id, date }); toast(`${d.label} is yours`) }) }, h('b', {}, d.label), h('small', {}, d.by ?? (d.kit || 'free'))))),
      !f.desks.length && h('p', {}, 'No desks yet. Add them below.'),
      h('div', { class: 'card' }, form([field('Your team', input('team', { value: f.myTeam }))], 'Save', async (v) => { await api('/me/team', 'POST', v); await state.show() })),
      boss && h('details', { class: 'card' }, h('summary', {}, 'Change the floor plan'), form([h('div', { class: 'row' }, field('Label', input('label', { required: true })), field('Column', input('col', { type: 'number', value: 1, min: 1, max: 12 })), field('Row', input('row', { type: 'number', value: 1, min: 1, max: 20 })), field('Team', input('team')), field('Kit', input('kit')))], 'Add desk', async (v) => { await api('/desks', 'POST', { ...v, col: Number(v.col), row: Number(v.row) }); await state.show() }), h('div', { class: 'row' }, f.desks.map((d) => h('button', { onclick: act(async () => { if (confirm(`Remove desk ${d.label} and its future bookings?`)) await api(`/desks/${d.id}/remove`, 'POST', {}) }) }, `Remove ${d.label}`))))]
  } },
  usage: { label: 'Usage', owner: true, async render() {
    const u = await api('/usage')
    return [head('Usage', h('span', {}, `${u.desks} desks, last four weeks`)), table(['Day', 'Used', 'No shows', ''], u.days.map((d) => tr([d.date, d.used, d.missed, h('div', { class: 'meter', style: `--p:${d.percent}%` }, `${d.percent}%`)])), 'No bookings yet.'), h('h2', {}, 'Booked but did not arrive'), table(['Name', 'Times'], u.noShows.map((n) => tr([n.name, n.n])), 'Nobody.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Office'), form([field('Name', input('office', { value: state.data.office, required: true })), field('Check in by', input('checkInBy', { type: 'time', value: state.data.checkInBy })), field('Days bookable ahead', input('ahead', { type: 'number', value: state.data.ahead }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Seatplan', screens, load: async () => { const s = await api('/settings'); return { title: s.office, ...s } } })
guard(() => app.show())()
