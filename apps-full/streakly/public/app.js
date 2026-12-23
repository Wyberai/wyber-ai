import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const ICONS = ['✅', '🏃', '📖', '🧘', '💧', '🌱', '🎸', '🛏️']

function edit(state, habit) {
  const x = dialog(habit ? 'Edit habit' : 'New habit', form([
    field('What will you keep?', input('name', { required: true, value: habit?.name ?? '' })),
    h('div', { class: 'row' }, ICONS.map((i, n) => h('label', { class: 'pick' }, input('icon', { type: 'radio', value: i, checked: habit ? habit.icon === i : n === 0 }), h('span', {}, i)))),
    h('div', { class: 'row' }, DAYS.map((d, i) => h('label', { class: 'pick' }, input('d' + i, { type: 'checkbox', checked: habit ? habit.days.includes(i) : true }), h('span', {}, d)))),
  ], 'Save', async (v) => { await api('/habits', 'POST', { id: habit?.id, name: v.name, icon: v.icon, days: [0, 1, 2, 3, 4, 5, 6].filter((i) => v['d' + i]) }); x.close(); await state.show() }))
}
const mark = (state, habit, body) => guard(async () => { await send(`/habits/${habit.id}/mark`, 'POST', body); await state.show() })
const week = (state, x) => h('div', { class: 'week' }, x.week.map((d) => h('button', { class: 'dot ' + d.state, 'aria-label': `${d.date} ${d.state}`, onclick: mark(state, x, { date: d.date, state: d.state === 'done' ? 'clear' : 'done' }) }, DAYS[d.day][0])))

const tabs = {
  today: { label: 'Today', icon: '☀', async render(state) {
    const d = await api('/today')
    const due = d.habits.filter((x) => x.dueToday)
    return [
      ring(due.filter((x) => x.today === 'done').length, due.length, 'kept today'),
      due.map((x) => sheet('', h('div', { class: 'row habit ' + (x.today ?? '') }, h('span', { class: 'big' }, x.icon), h('div', { class: 'grow' }, h('h2', {}, x.name), h('span', { class: 'muted' }, `🔥 ${x.current} in a row`)), h('button', { class: x.today === 'done' ? '' : 'primary', onclick: mark(state, x, { state: x.today === 'done' ? 'clear' : 'done' }) }, x.today === 'done' ? 'Done ✓' : 'Done'), h('button', { class: 'ghost', onclick: mark(state, x, { state: x.today === 'skipped' ? 'clear' : 'skipped' }) }, x.today === 'skipped' ? 'Skipped' : 'Skip')))),
      !due.length && sheet('', h('p', {}, d.habits.length ? 'Nothing due today. Enjoy it.' : 'Add your first habit below.')),
      h('button', { class: 'primary', onclick: () => edit(state) }, 'New habit'),
    ]
  } },
  streaks: { label: 'Streaks', icon: '🔥', async render(state) {
    const d = await api('/today')
    return d.habits.length ? d.habits.map((x) => sheet(`${x.icon} ${x.name}`, h('div', { class: 'row between' }, h('span', {}, `Now ${x.current}`), h('span', {}, `Best ${x.best}`), h('span', {}, `${x.rate}% kept`)), week(state, x), h('p', { class: 'muted' }, 'Tap a day to tick it.'), h('div', { class: 'row' }, h('button', { onclick: () => edit(state, x) }, 'Edit'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Stop tracking ${x.name}?`)) { await api(`/habits/${x.id}`, 'DELETE'); await state.show() } }) }, 'Archive')))) : sheet('', h('p', {}, 'No habits yet.'))
  } },
}

phone({ root: $('#root'), appName: 'Streakly', tabs }).show()
