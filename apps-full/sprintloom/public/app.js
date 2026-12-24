import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const COLUMNS = [['todo', 'To do'], ['doing', 'In progress'], ['review', 'In review'], ['done', 'Done']]
const options = (list) => list.map((x) => [x, x[0].toUpperCase() + x.slice(1)])
let projectId = null

const issueFields = (people, i = {}) => [
  field('Title', input('title', { required: true, value: i.title })),
  field('Details', h('textarea', { name: 'body', rows: 3 }, i.body ?? '')),
  h('div', { class: 'row' }, field('Type', select('type', options(['story', 'bug', 'chore']), i.type ?? 'story')), field('Priority', select('priority', options(['low', 'medium', 'high', 'urgent']), i.priority ?? 'medium')), field('Points', input('points', { type: 'number', min: 0, max: 100, value: i.points ?? 0 }))),
  field('Assigned to', select('assignee', [['', 'No one'], ...people.map((p) => [p.id, p.name])], i.assignee ?? '')),
]

function newIssue(state) {
  const d = dialog('New issue', form(issueFields(state.data.people), 'Add to backlog', async (v) => { await api('/issues', 'POST', { ...v, projectId, points: Number(v.points) }); d.close(); await state.show() }))
}

async function openIssue(state, iid) {
  const i = await api('/issues/' + iid)
  const again = async () => { d.close(); await state.show(); await openIssue(state, iid) }
  const open = state.data.work.sprints.filter((s) => s.state !== 'closed')
  const d = dialog(`${i.ref} · ${i.title}`, h('div', { class: 'stack' },
    form([...issueFields(state.data.people, i), h('div', { class: 'row' }, field('Status', select('status', COLUMNS, i.status)), field('Sprint', select('sprintId', [['', 'Backlog'], ...open.map((s) => [s.id, s.name])], i.sprintId ?? '')))],
      'Save', async (v) => { await api('/issues/' + iid, 'PATCH', { ...v, points: Number(v.points) }); d.close(); await state.show(); toast('Saved') }),
    h('h3', {}, 'Comments'), i.comments.map((c) => h('div', {}, h('div', { class: 'muted' }, `${c.who} · ${when(c.at)}`), h('p', {}, c.body))),
    form([h('textarea', { name: 'body', rows: 2, required: true, 'aria-label': 'Comment' })], 'Comment', async (v) => { await api(`/issues/${iid}/comments`, 'POST', v); await again() }),
    state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm(`Delete ${i.ref}?`)) return; await api('/issues/' + iid, 'DELETE'); d.close(); await state.show() }) }, 'Delete issue')))
}

const card = (state, i, extra = {}) => h('button', {
  class: `issue ${i.priority}`, draggable: 'true', 'data-id': i.id,
  ondragstart: (e) => e.dataTransfer.setData('text', i.id), onclick: guard(() => openIssue(state, i.id)), ...extra,
}, h('span', { class: 'ref' }, `${i.ref} · ${i.type}`), h('span', {}, i.title), h('span', { class: 'muted' }, i.assigneeName ?? 'No one'), h('span', { class: 'points' }, i.points))

function dropZone(state, el, change) {
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over') })
  el.addEventListener('dragleave', () => el.classList.remove('over'))
  el.addEventListener('drop', guard(async (e) => {
    e.preventDefault()
    const moved = e.dataTransfer.getData('text')
    const above = e.target.closest('.issue')?.dataset.id
    try { await api('/issues/' + moved, 'PATCH', { ...change, ...(above && above !== moved ? { above } : {}) }) } finally { await state.show() }
  }))
  return el
}

const picker = (state) => h('select', { 'aria-label': 'Project', style: 'width:auto', onchange: (e) => { projectId = e.target.value; state.show() } }, state.data.projects.map((p) => h('option', { value: p.id, selected: p.id === projectId }, p.name)))

function chart(points) {
  const top = Math.max(1, ...points.map((p) => Math.max(p.ideal, p.left ?? 0)))
  const line = (key, cls) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'polyline')
    el.setAttribute('class', cls)
    el.setAttribute('points', points.map((p, i) => (p[key] == null ? null : `${(i / Math.max(1, points.length - 1)) * 590 + 5},${205 - (p[key] / top) * 190}`)).filter(Boolean).join(' '))
    return el
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  for (const [k, v] of [['class', 'chart'], ['viewBox', '0 0 600 215'], ['preserveAspectRatio', 'none'], ['role', 'img'], ['aria-label', 'Burndown: points left each day']]) svg.setAttribute(k, v)
  svg.append(line('ideal', 'ideal'), line('left', 'left'))
  return svg
}

const screens = {
  board: { label: 'Board', async render(state) {
    const { issues, sprints, project } = state.data.work
    const active = sprints.find((s) => s.state === 'active')
    const shown = issues.filter((i) => (active ? i.sprintId === active.id : i.status !== 'done'))
    const columns = COLUMNS.map(([key, label]) => {
      const here = shown.filter((i) => i.status === key)
      const busy = issues.filter((i) => i.status === 'doing').length
      return dropZone(state, h('section', { class: 'column' + (key === 'doing' && busy >= project.wip ? ' full' : '') }, h('h3', {}, `${label} · ${here.length}`, key === 'doing' ? ` of ${project.wip} max` : ''), here.map((i) => card(state, i))), { status: key })
    })
    return [head(active ? active.name : 'Board', picker(state), h('button', { class: 'primary', onclick: () => newIssue(state) }, 'New issue')),
      h('p', { class: 'muted' }, active ? `${active.goal || 'No goal set'} · ends ${active.finish}` : 'No sprint is running, so this shows all open work.'),
      h('div', { class: 'board' }, columns)]
  } },
  backlog: { label: 'Backlog', async render(state) {
    const { issues, sprints } = state.data.work
    const open = sprints.filter((s) => s.state !== 'closed')
    const run = (sid, what) => guard(async () => { const r = await api(`/sprints/${sid}/${what}`, 'POST', {}); if (what === 'complete') toast(`${r.completed} points done, ${r.carried} issues carried over`); await state.show() })
    const zone = (title, sid, list, action) => dropZone(state, h('section', { class: 'drop' }, h('div', { class: 'row between' }, h('h2', {}, `${title} · ${list.reduce((n, i) => n + i.points, 0)} points`), action), h('div', { class: 'list' }, list.length ? list.map((i) => card(state, i)) : h('p', { class: 'muted' }, 'Drag issues here.'))), { sprintId: sid })
    const planSprint = () => { const d = dialog('New sprint', form([field('Name', input('name', { required: true, value: `Sprint ${sprints.length + 1}` })), field('Goal', input('goal')), field('Ends', input('finish', { type: 'date' }))], 'Create sprint', async (v) => { await api('/sprints', 'POST', { ...v, projectId }); d.close(); await state.show() })) }
    return [head('Backlog', picker(state), h('button', { onclick: planSprint }, 'New sprint'), h('button', { class: 'primary', onclick: () => newIssue(state) }, 'New issue')),
      open.map((s) => zone(s.name + (s.state === 'active' ? ' (running)' : ''), s.id, issues.filter((i) => i.sprintId === s.id), s.state === 'active' ? h('button', { onclick: run(s.id, 'complete') }, 'Complete sprint') : h('button', { onclick: run(s.id, 'start') }, 'Start sprint'))),
      zone('Backlog', '', issues.filter((i) => !i.sprintId && i.status !== 'done'))]
  } },
  mine: { label: 'My work', async render(state) {
    const rows = await api('/mine')
    return [head('My work'), table(['Ref', 'Title', 'Priority', 'Status', 'Points'], rows.map((i) => tr([i.ref, i.title, badge(i.priority, i.priority === 'urgent' ? 'bad' : ''), i.status, i.points], guard(async () => { projectId = i.projectId; await state.show(); await openIssue(state, i.id) }))), 'Nothing is assigned to you.')]
  } },
  reports: { label: 'Reports', async render(state) {
    const { sprints, issues } = state.data.work
    const running = sprints.find((s) => s.state === 'active') ?? sprints.filter((s) => s.state === 'closed').at(-1)
    const points = running ? await api(`/sprints/${running.id}/burndown`) : []
    const closed = sprints.filter((s) => s.state === 'closed')
    const count = (key) => Object.entries(issues.filter((i) => i.status !== 'done').reduce((m, i) => ((m[i[key] ?? 'No one'] = (m[i[key] ?? 'No one'] ?? 0) + 1), m), {})).map(([name, value]) => ({ name, value }))
    return [head('Reports', picker(state)),
      h('div', { class: 'stats' }, stat('Open issues', issues.filter((i) => i.status !== 'done').length), stat('Open bugs', issues.filter((i) => i.type === 'bug' && i.status !== 'done').length), stat('Average velocity', closed.length ? Math.round(closed.reduce((n, s) => n + s.completed, 0) / closed.length) : '—')),
      h('div', { class: 'card stack' }, h('h2', {}, running ? `Burndown · ${running.name}` : 'Burndown'), running ? chart(points) : h('p', { class: 'muted' }, 'Start a sprint to see its burndown.')),
      h('div', { class: 'split' }, bars('Points finished per sprint', closed.map((s) => ({ name: `${s.name} (of ${s.committed})`, value: s.completed }))), bars('Open work by person', count('assigneeName')), bars('Open work by priority', count('priority')))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const { project } = state.data.work
    return [head('Settings', picker(state)), h('div', { class: 'split' },
      h('div', { class: 'card stack' }, h('h2', {}, 'This project'), form([field('Name', input('name', { value: project.name, required: true })), field('Most issues in progress at once', input('wip', { type: 'number', min: 1, value: project.wip }))], 'Save project', async (v) => { await api('/projects/' + project.id, 'PATCH', { name: v.name, wip: Number(v.wip) }); toast('Saved'); await state.show() })),
      h('div', { class: 'card stack' }, h('h2', {}, 'New project'), form([field('Name', input('name', { required: true })), field('Short key, like WEB', input('key', { required: true, maxlength: 6 }))], 'Create project', async (v) => { projectId = (await api('/projects', 'POST', v)).id; await state.show() })),
      await adminCards(state.show))]
  } },
}

const { show } = shell({ root, appName: 'Sprintloom', screens, load: async () => {
  const [settings, projects, people] = await Promise.all([api('/settings'), api('/projects'), api('/people')])
  if (!projects.some((p) => p.id === projectId)) projectId = projects[0]?.id
  const work = projectId ? await api(`/projects/${projectId}/work`) : { project: { name: '', wip: 4 }, issues: [], sprints: [] }
  return { title: settings.team, projects, people, work }
} })
guard(show)()
