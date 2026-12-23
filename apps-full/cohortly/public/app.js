import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const today = () => new Date().toLocaleDateString('en-CA')

const screens = {
  cohorts: { label: 'Cohorts', async render(state) {
    const [rows, courses] = await Promise.all([api('/cohorts'), api('/courses')])
    const boss = state.me.role === 'owner'
    const add = () => { const d = dialog('New cohort', form([field('Course', select('courseId', courses.map((c) => [c.id, c.title]), courses[0]?.id)), field('Name', input('name', { required: true })), field('Starts', input('start', { type: 'date', required: true, value: today() })), field('Seats', input('seats', { type: 'number', value: 30 }))], 'Create', async (v) => { await api('/cohorts', 'POST', { ...v, seats: Number(v.seats) }); d.close(); await state.show() })) }
    const open = guard(async (id) => { const c = await api('/cohorts/' + id); dialog(`${c.course} · ${c.name}`, h('div', { class: 'stack' }, h('p', {}, 'Sign-up page: ', h('a', { href: '/?join=' + c.code, target: '_blank' }, '/?join=' + c.code)), table(['Student', 'Progress', 'Behind', 'Link', 'Certificate'], c.roster.map((s) => tr([`${s.name} · ${s.email}`, h('progress', { value: s.done, max: s.total || 1, title: `${s.done} of ${s.total}` }), s.behind ? badge(s.behind + ' lessons', 'warn') : '—', h('a', { href: '/?learn=' + s.token, target: '_blank' }, 'open'), s.certificate ? h('a', { href: '/?certificate=' + s.certificate, target: '_blank' }, 'view') : '—'])), 'Nobody has joined yet.'))) })
    return [head('Cohorts', boss && courses.length > 0 && h('button', { class: 'primary', onclick: add }, 'New cohort')), table(['Course', 'Cohort', 'Starts', 'Students', 'Seats'], rows.map((c) => tr([c.course, c.name, c.start, c.students, c.seats], () => open(c.id))), 'Start a cohort, then share its sign-up link.')]
  } },
  review: { label: 'Review', async render(state) {
    const rows = await api('/review')
    return [head('Work to review'), rows.map((w) => h('article', { class: 'card stack page-note' }, h('div', { class: 'row between' }, h('b', {}, `${w.student} · ${w.lesson}`), h('small', { class: 'muted' }, when(w.at))), h('p', { class: 'muted' }, w.task), h('p', { class: 'work' }, w.work), ((note) => [note, h('div', { class: 'row' }, ...[[true, 'Pass'], [false, 'Ask for another go']].map(([passed, label]) => h('button', { class: passed ? 'primary' : '', onclick: guard(async () => { await api('/review', 'POST', { studentId: w.studentId, lessonId: w.lessonId, passed, feedback: note.value }); await state.show() }) }, label)))])(h('textarea', { rows: 2, placeholder: 'Feedback', 'aria-label': 'Feedback' })))), !rows.length && h('p', { class: 'muted' }, 'Nothing waiting.')]
  } },
  courses: { label: 'Courses', async render(state) {
    const rows = await api('/courses')
    const boss = state.me.role === 'owner'
    const lesson = (course, l) => { const d = dialog(l ? l.title : 'New lesson', form([field('Title', input('title', { required: true, value: l?.title })), field('Opens on day (0 is the first day)', input('day', { type: 'number', min: 0, value: l?.day ?? 0 })), field('Lesson', h('textarea', { name: 'body', rows: 8, required: true }, l?.body ?? '')), field('Task to hand in (optional)', h('textarea', { name: 'task', rows: 2 }, l?.task ?? ''))], 'Save', async (v) => { await api(l ? '/lessons/' + l.id : `/courses/${course.id}/lessons`, l ? 'PATCH' : 'POST', { ...v, day: Number(v.day) }); d.close(); await state.show() })) }
    const add = () => { const d = dialog('New course', form([field('Title', input('title', { required: true })), field('In one line', input('summary'))], 'Create', async (v) => { await api('/courses', 'POST', v); d.close(); await state.show() })) }
    return [head('Courses', boss && h('button', { class: 'primary', onclick: add }, 'New course')), rows.map((c) => h('section', { class: 'card stack' }, h('h2', {}, c.title), h('p', { class: 'muted' }, c.summary), table(['Day', 'Lesson', 'Task'], c.lessons.map((l) => tr([l.day, l.title, l.task ? 'yes' : '—'], boss ? () => lesson(c, l) : null)), 'No lessons yet.'), boss && h('button', { onclick: () => lesson(c) }, 'Add lesson')))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'School'), form([field('Name', input('school', { value: state.data.school, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function join(code) {
  const c = await api('/public/join/' + code)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, c.school), h('h1', {}, c.course), h('p', {}, c.summary), h('p', {}, `${c.cohort} starts ${c.start} · ${c.left} places left`), c.left ? h('div', { class: 'card' }, form([field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Join', async (v) => { await api('/public/join/' + code, 'POST', v); swap(root, h('div', { class: 'page' }, h('h1', {}, 'Check your email'), h('p', {}, 'Your private course link is on its way.'))) })) : badge('full', 'bad')))
}
async function learn(token, shown) {
  const c = await api('/public/learn/' + token)
  const l = c.lessons.find((x) => x.id === shown && x.open) ?? c.lessons.find((x) => x.open && x.state !== 'done') ?? c.lessons.find((x) => x.open)
  const mark = (x) => (!x.open ? '○' : x.state === 'done' ? '●' : '◐')
  swap(root, h('div', { class: 'classroom' }, h('nav', { class: 'path' }, h('b', {}, c.course), h('small', { class: 'muted' }, `${c.done} of ${c.lessons.length} done`), c.lessons.map((x) => h('button', { class: x.id === l?.id ? 'on' : '', disabled: x.open ? null : true, onclick: guard(() => learn(token, x.id)) }, `${mark(x)} ${x.title}${x.open ? '' : ' · ' + x.opens}`)), !!c.certificate && h('a', { href: '/?certificate=' + c.certificate }, 'Your certificate')),
    l ? h('article', { class: 'stack lesson' }, h('h1', {}, l.title), l.body.split('\n').map((p) => h('p', {}, p)),
      !!l.task && h('p', {}, h('b', {}, 'Your task: '), l.task), !!l.feedback && h('p', { class: 'card' }, h('b', {}, 'Feedback: '), l.feedback),
      l.state === 'done' ? badge('complete', 'good') : l.state === 'submitted' ? badge('waiting for feedback', 'warn') : form(l.task ? [field('Your work', h('textarea', { name: 'work', rows: 6, required: true }, l.work))] : [], l.task ? 'Hand in' : 'Mark as read', async (v) => { await api(`/public/learn/${token}/${l.id}`, 'POST', v); toast('Saved'); await learn(token, l.id) })) : h('p', {}, `The first lesson opens on ${c.lessons[0]?.opens}.`)))
}
async function certificate(code) {
  const c = await api('/public/certificate/' + code)
  swap(root, h('div', { class: 'page certificate' }, h('p', {}, c.school), h('h1', {}, c.name), h('p', {}, 'has completed'), h('h2', {}, c.course), h('p', { class: 'muted' }, `Issued ${c.issued} · check code ${c.code}`), h('button', { onclick: () => print() }, 'Print')))
}

const q = new URLSearchParams(location.search)
const { show } = shell({ root, appName: 'Cohortly', screens, load: async () => { const s = await api('/settings'); return { title: s.school, ...s } } })
guard(() => (q.has('join') ? join(q.get('join')) : q.has('learn') ? learn(q.get('learn')) : q.has('certificate') ? certificate(q.get('certificate')) : show()))()
