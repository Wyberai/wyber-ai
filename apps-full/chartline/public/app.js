import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, adminCards, shell } from '/ui.js'

const root = $('#root')
let date = new Date().toLocaleDateString('en-CA'), who = ''
const tone = { booked: '', arrived: 'warn', 'in room': 'good', done: 'good', 'no-show': 'bad' }

async function book(state) {
  const types = await api('/types')
  const d = dialog('Book appointment', form([field('Patient name', input('patient', { required: true })), field('Date of birth', input('dob', { type: 'date', required: true })), field('Phone', input('phone')), field('See', select('providerId', state.data.people.map((p) => [p.id, p.name]), who || state.me.id)), field('Type', select('typeId', types.map((t) => [t.id, `${t.name} · ${t.minutes} min`]), types[0]?.id)), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: date, required: true })), field('Time', input('time', { type: 'time', value: '09:00', step: 300, required: true }))), field('Reason', input('reason'))], 'Book', async (v) => { await api('/appts', 'POST', v); date = v.date; d.close(); await state.show() }))
}

const screens = {
  day: { label: 'The day', async render(state) {
    const { appts, rooms } = await api(`/day?date=${date}${who ? '&provider=' + who : ''}`)
    const act = (a, action, extra) => guard(async () => { await api(`/appts/${a.id}/move`, 'POST', { action, ...extra }); await state.show() })
    const card = (a) => {
      const free = rooms.filter((r) => !r.occupant)
      const room = a.state === 'arrived' && h('select', { 'aria-label': 'Room for ' + a.patient, onchange: (e) => act(a, 'room', { roomId: e.target.value })() }, h('option', { value: '' }, 'Call to…'), free.map((r) => h('option', { value: r.id }, r.name)))
      return h('article', { class: 'slip ' + a.state.replace(/ /g, '-') }, h('div', { class: 'row between' }, h('b', {}, a.time), h('code', {}, a.code)), h('strong', {}, a.patient), h('small', { class: 'muted' }, `${a.type} · ${a.provider}${a.reason ? ' · ' + a.reason : ''}`),
        a.waiting != null && a.state === 'arrived' && badge(`waiting ${a.waiting} min`, a.waiting > 15 ? 'bad' : 'warn'), a.room && a.state === 'in room' && badge(a.room, 'good'),
        h('div', { class: 'row' }, a.state === 'booked' && [h('button', { class: 'primary', onclick: act(a, 'arrive') }, 'Arrived'), h('button', { class: 'ghost', onclick: act(a, 'noshow') }, 'No-show'), h('button', { class: 'ghost', onclick: act(a, 'cancel') }, 'Cancel')], room, a.state === 'in room' && h('button', { onclick: act(a, 'done') }, 'Done')))
    }
    const lanes = [['booked', 'Expected'], ['arrived', 'Waiting'], ['in room', 'With clinician'], ['done', 'Done']]
    return [head('The day', h('input', { type: 'date', value: date, style: 'width:auto', 'aria-label': 'Day', onchange: (e) => { date = e.target.value; state.show() } }), select('who', [['', 'Everyone'], ...state.data.people.map((p) => [p.id, p.name])], who), h('a', { href: '/?display', target: '_blank' }, 'Waiting-room screen'), h('button', { class: 'primary', onclick: guard(() => book(state)) }, 'Book')),
      h('div', { class: 'rooms' }, rooms.map((r) => h('span', { class: r.occupant ? 'busy' : '' }, h('b', {}, r.name), r.occupant ?? 'free'))),
      h('div', { class: 'flow' }, lanes.map(([k, label]) => h('section', {}, h('h3', {}, `${label} · ${appts.filter((a) => a.state === k).length}`), appts.filter((a) => a.state === k || (k === 'done' && a.state === 'no-show')).map(card))))]
  } },
  stats: { label: 'Numbers', owner: true, async render() {
    const s = await api('/stats')
    return [head('Numbers'), h('div', { class: 'stats' }, stat('Patients seen', s.seen), stat('No-shows', s.noShow + '%'), stat('Average wait', s.wait + ' min'))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const types = await api('/types')
    
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Clinic'), form([field('Name', input('clinic', { value: state.data.clinic, required: true })), h('div', { class: 'row' }, field('Opens', input('open', { type: 'time', value: state.data.open })), field('Closes', input('close', { type: 'time', value: state.data.close })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })),
      h('div', { class: 'card stack' }, h('h2', {}, 'Appointment types'), table(['Type', 'Minutes'], types.map((t) => tr([t.name, t.minutes])), ''), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Minutes', input('minutes', { type: 'number', required: true })))], 'Add type', async (v) => { await api('/types', 'POST', { ...v, minutes: Number(v.minutes) }); await state.show() }), form([field('New room', input('name', { required: true }))], 'Add room', async (v) => { await api('/rooms', 'POST', v); toast('Room added') })), await adminCards(state.show))]
  } },
}
document.addEventListener('change', (e) => { if (e.target.name === 'who' && e.target.closest('main, header, body') && !e.target.closest('dialog')) { who = e.target.value; app.show() } })

async function display() {
  const d = await api('/public/display')
  swap(root, h('div', { class: 'wall' }, h('h1', {}, d.clinic), h('div', {}, d.called.map((c) => h('p', { class: 'call' }, h('b', {}, c.code), ' → ' + c.room)), !d.called.length && h('p', {}, 'Please take a seat')), h('p', { class: 'muted' }, 'Waiting: ' + (d.waiting.join('  ') || 'no one'))))
  setTimeout(guard(display), 5000)
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Chartline', screens, load: async () => { const [s, people] = await Promise.all([api('/settings'), api('/people')]); return { title: s.clinic, ...s, people } } })
guard(() => (q.has('display') ? display() : app.show()))()
