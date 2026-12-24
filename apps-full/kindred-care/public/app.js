import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
let date = null
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const tone = { planned: '', 'checked in': 'warn', 'notes added': 'warn', completed: 'good' }

const screens = {
  rota: { label: 'Rota', async render(state) {
    const d = await api('/rota' + (date ? '?date=' + date : ''))
    date = d.date
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const add = () => { if (!d.clients.length || !d.carers.length) return toast('Add a client and a carer first', 'bad'); const x = dialog('Plan visits', form([h('div', { class: 'row' }, field('Client', select('client', d.clients.map((c) => [c.id, c.name]), d.clients[0].id)), field('Carer', select('carer', d.carers.map((c) => [c.id, c.name]), d.carers[0].id))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.date, min: d.today })), field('Time', input('start', { type: 'time', value: '09:00' })), field('Minutes', input('length', { type: 'number', value: 45 })), field('Repeat weekly for', input('weeks', { type: 'number', value: 1 })))], 'Plan', async (v) => { await api('/visits', 'POST', { ...v, length: Number(v.length), weeks: Number(v.weeks) }); x.close(); await state.show() })) }
    return [head('Rota', input('date', { type: 'date', value: d.date, onchange: guard(async (e) => { date = e.target.value; await state.show() }) }), h('button', { class: 'primary', onclick: add }, 'Plan visits')),
      d.concerns.map((v) => h('div', { class: 'card concern' }, h('b', {}, `Concern · ${v.clientName} · ${v.date}`), h('p', {}, v.concern), form([field('What was done', input('action', { required: true }))], 'Close', (f) => post(`/visits/${v.id}/seen`, f)))),
      h('div', { class: 'day' }, d.visits.map((v) => h('article', { class: `visit ${v.stage.replace(' ', '-')}${v.late ? ' late' : ''}` }, h('time', {}, clock(v.start)), h('div', { class: 'stack' }, h('div', { class: 'row' }, h('b', {}, v.clientName), badge(v.stage, tone[v.stage]), v.late && badge('not checked in', 'bad')), h('small', {}, `${v.carerName} · ${v.length} min · ${v.address}`), v.done && h('ul', {}, v.done.map((t) => h('li', {}, t.done ? '✓ ' : '✗ ', t.task, t.why && ` (${t.why})`))), v.note && h('p', {}, v.note), !v.checkin && h('div', { class: 'row' }, select('c-' + v.id, d.carers.map((c) => [c.id, c.name]), v.carer), h('button', { onclick: guard(() => post(`/visits/${v.id}/carer`, { carer: $(`select[name="c-${v.id}"]`).value })) }, 'Reassign'), h('button', { onclick: guard(async () => { if (confirm('Cancel this visit?')) await post(`/visits/${v.id}/cancel`) }) }, 'Cancel'))))), !d.visits.length && h('p', { class: 'muted' }, 'No visits that day.'))]
  } },
  people: { label: 'People', async render(state) {
    const d = await api('/rota')
    const boss = state.me.role === 'owner'
    return [head('People'), table(['Client', 'Address', 'Care tasks', 'Family'], d.clients.map((c) => tr([c.name, c.address, c.tasks.join(', '), h('a', { href: '/?family=' + c.family, target: '_blank' }, 'Family page')])), 'No clients yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Address', input('address', { required: true })), field('Family email', input('email', { type: 'email' }))), field('Care tasks, one per line', h('textarea', { name: 'tasks', rows: 4, required: true })), field('What the carer must know', input('needs'))], 'Add client', async (v) => { await api('/clients', 'POST', { ...v, tasks: v.tasks.split('\n') }); await state.show() })), table(['Carer', 'Their day', ''], d.carers.map((c) => tr([c.name, h('a', { href: '/?carer=' + c.token, target: '_blank' }, 'Carer page'), boss && h('button', { onclick: guard(async () => { if (!confirm(`${c.name} has left?`)) return; await api(`/carers/${c.id}/leave`, 'POST', {}); await state.show() }) }, 'Left')])), 'No carers yet.'), boss && h('div', { class: 'card' }, form([field('Carer name', input('name', { required: true }))], 'Add carer', async (v) => { await api('/carers', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Service'), form([field('Name', input('service', { value: state.data.service, required: true })), field('Flag as late after, minutes', input('lateAfter', { type: 'number', value: state.data.lateAfter }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function carerPage(token, given) {
  const c = given ?? await api('/public/carer/' + token)
  const send = async (body) => carerPage(token, await api('/public/carer/' + token, 'POST', body))
  const report = (v) => h('form', { class: 'stack', onsubmit: guard(async (e) => { e.preventDefault(); const f = new FormData(e.target); const tasks = v.tasks.map((_, i) => ({ done: f.get('t' + i) === 'yes' ? true : f.get('t' + i) === 'no' ? false : null, why: f.get('w' + i) })); await send({ id: v.id, action: 'close', tasks, note: f.get('note'), concern: f.get('concern') }); toast('Visit closed') }) }, v.tasks.map((t, i) => h('fieldset', {}, h('legend', {}, t), ['yes', 'no'].map((o) => h('label', {}, h('input', { type: 'radio', name: 't' + i, value: o }), o === 'yes' ? ' Done ' : ' Not done ')), h('input', { name: 'w' + i, placeholder: 'If not, why' }))), field('Visit note', h('textarea', { name: 'note', rows: 3 })), field('Any concern for the office?', input('concern')), h('button', { class: 'primary' }, 'Finish visit'))
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, c.name), c.visits.map((v) => h('div', { class: 'card stack' }, h('b', {}, `${v.date === c.today ? '' : 'Tomorrow '}${v.start} · ${v.client}`), h('small', {}, `${v.address} · ${v.length} min`), v.needs && h('p', {}, v.needs), badge(v.stage, tone[v.stage]), v.date === c.today && v.stage === 'planned' && h('button', { class: 'primary', onclick: guard(() => send({ id: v.id, action: 'checkin' })) }, 'Check in'), v.stage === 'checked in' && report(v))), !c.visits.length && h('p', {}, 'No visits.')))
}
async function familyPage(token) {
  const f = await api('/public/family/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, f.service), h('h1', {}, f.name), f.visits.map((v) => h('div', { class: 'card' }, h('b', {}, `${v.date} at ${v.start} · ${v.carer} · ${v.minutes} min`), h('ul', {}, v.tasks.map((t) => h('li', {}, t.done ? '✓ ' : '✗ ', t.task, t.why && ` (${t.why})`))), h('p', {}, v.note))), !f.visits.length && h('p', {}, 'No completed visits yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Kindred Care', screens, load: async () => { const s = await api('/settings'); return { title: s.service, ...s } } })
guard(() => (q.has('carer') ? carerPage(q.get('carer')) : q.has('family') ? familyPage(q.get('family')) : app.show()))()
