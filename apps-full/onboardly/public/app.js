import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
let team = ''
const tone = { complete: 'good', 'in progress': 'warn', blocked: 'bad', 'to do': '' }
const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
const ring = (done, total) => h('div', { class: 'ring', style: `--p:${total ? done / total * 100 : 0}` }, h('b', {}, `${done}/${total}`))
const control = (s, after) => s.blockedBy ? h('small', {}, 'after ' + s.blockedBy) : h('select', { 'aria-label': 'State of ' + s.title, onchange: guard(async (e) => { await api('/steps/' + s.id, 'POST', { state: e.target.value }); await after() }) }, ['to do', 'in progress', 'complete'].map((x) => h('option', { value: x, selected: x === s.state ? true : null }, x)))

async function open(state, id) {
  const s = await api('/starters/' + id)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const d = dialog(s.name, h('div', { class: 'stack' }, h('p', { class: 'muted' }, `${s.role} · starts ${s.start}${s.buddy ? ' · buddy ' + s.buddy : ''}`), boss && h('a', { href: '/?me=' + s.token, target: '_blank' }, 'Their page'),
    h('ol', { class: 'path' }, s.steps.map((x) => h('li', { class: x.state.replace(' ', '-') + (x.late ? ' late' : '') }, h('div', {}, h('b', {}, x.title), h('small', {}, `${x.team} · ${x.due}${x.done_by ? ' · done by ' + x.done_by : ''}`)), control(x, again)))),
    form([h('div', { class: 'row' }, field('Extra step', input('title', { required: true })), field('Team', input('team', { required: true })), field('Due', input('due', { type: 'date', value: s.start })))], 'Add step', async (v) => { await api(`/starters/${id}/steps`, 'POST', v); await again() }),
    boss && form([field('Change start date', input('date', { type: 'date', value: s.start }))], 'Move', async (v) => { await api(`/starters/${id}/start`, 'POST', v); await again() })))
}

const screens = {
  people: { label: 'Starters', async render(state) {
    const [rows, plans] = await Promise.all([api('/starters'), api('/plans')])
    const add = () => { const d = dialog('New starter', form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Role', input('role', { required: true })), field('Starts', input('start', { type: 'date', value: later(14) })), field('Checklist', select('planId', plans.map((p) => [p.id, p.name]), plans[0]?.id)), field('Buddy', input('buddy')), field('Welcome note', h('textarea', { name: 'welcome', rows: 3 }))], 'Add', async (v) => { await api('/starters', 'POST', v); d.close(); await state.show() })) }
    return [head('Starters', state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New starter')), h('div', { class: 'people' }, rows.map((s) => h('button', { class: 'person', onclick: guard(() => open(state, s.id)) }, ring(s.done, s.total), h('b', {}, s.name), h('small', {}, s.role), h('span', {}, s.days > 0 ? `starts in ${s.days} days` : s.days === 0 ? 'starts today' : `day ${1 - s.days}`), h('div', { class: 'row' }, s.late > 0 && badge(s.late + ' late', 'bad'), s.done === s.total && badge('all done', 'good'))))), !rows.length && h('p', { class: 'muted' }, 'Add your next joiner.')]
  } },
  work: { label: 'To do', async render(state) {
    const rows = await api('/work')
    const teams = [...new Set(rows.map((r) => r.team))]
    return [head('To do', select('team', [['', 'Every team'], ...teams.map((t) => [t, t])], team)), table(['Due', 'For', 'Step', 'Team', 'State'], rows.filter((r) => !team || r.team === team).map((r) => tr([badge(r.due, r.late ? 'bad' : ''), r.starter, r.title, r.team, control(r, state.show)])), 'Nothing outstanding.')]
  } },
  lists: { label: 'Checklists', owner: true, async render(state) {
    const plans = await api('/plans')
    return [head('Checklists'), plans.map((p) => h('div', { class: 'card stack' }, h('h2', {}, p.name), table(['Day', 'Step', 'Team', 'Waits for'], p.steps.map((s) => tr([s.offset_days, s.title, s.team, p.steps.find((x) => x.id === s.after_id)?.title ?? ''])), 'No steps yet.'), form([h('div', { class: 'row' }, field('Step', input('title', { required: true })), field('Team (Starter = the new person)', input('team', { required: true })), field('Days from start', input('offset', { type: 'number', value: 0 })), field('Waits for', select('afterId', [['', 'nothing'], ...p.steps.map((s) => [s.id, s.title])], '')))], 'Add step', async (v) => { await api(`/plans/${p.id}/steps`, 'POST', { ...v, offset: Number(v.offset) }); await state.show() }))), h('div', { class: 'card' }, form([field('New checklist', input('name', { required: true }))], 'Create', async (v) => { await api('/plans', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}
document.addEventListener('change', (e) => { if (e.target.name === 'team' && e.target.tagName === 'SELECT') { team = e.target.value; app.show() } })

async function mePage(token) {
  const m = await api('/public/me/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, m.company), h('h1', {}, `Welcome, ${m.name.split(' ')[0]}`), h('p', {}, `${m.role}, starting ${m.start}.${m.buddy ? ` ${m.buddy} is your buddy.` : ''}`), m.welcome && h('blockquote', {}, m.welcome), h('div', { class: 'row' }, ring(m.done, m.total), h('span', {}, 'of everything is ready for you')),
    h('h2', {}, 'Yours to do'), h('ol', { class: 'path' }, m.steps.map((s) => h('li', { class: s.state.replace(' ', '-') }, h('div', {}, h('b', {}, s.title), h('small', {}, s.blockedBy ? 'once ' + s.blockedBy + ' is done' : 'by ' + s.due)), h('input', { type: 'checkbox', 'aria-label': s.title, checked: s.state === 'complete' ? true : null, disabled: s.blockedBy ? true : null, onchange: guard(async (e) => { await api('/public/me/' + token, 'POST', { step: s.id, done: e.target.checked }); toast('Saved'); await mePage(token) }) }))))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Onboardly', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
