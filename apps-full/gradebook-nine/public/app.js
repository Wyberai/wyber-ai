import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell, downloadCsv } from '/ui.js'

const root = $('#root')
const today = () => new Date().toLocaleDateString('en-CA')
let classId = ''

async function current(state) {
  const classes = await api('/classes')
  if (!classes.some((c) => c.id === classId)) classId = classes[0]?.id ?? ''
  const pick = select('class', classes.map((c) => [c.id, c.name]), classId)
  pick.setAttribute('aria-label', 'Class'); pick.style.width = 'auto'
  pick.addEventListener('change', () => { classId = pick.value; state.show() })
  return { classes, pick, book: classId ? await api('/classes/' + classId) : null }
}

const nothing = (title) => [head(title), h('p', { class: 'muted' }, 'No class is assigned to you yet.')]

const screens = {
  marks: { label: 'Marks', async render(state) {
    const { pick, book } = await current(state)
    if (!book) return nothing('Marks')
    const cell = (s, w) => {
      const m = book.marks.find((x) => x.workId === w.id && x.studentId === s.id)
      const box = h('input', { class: 'mark ' + (m?.flag ?? ''), value: m?.flag === 'missing' ? 'M' : m?.flag === 'excused' ? 'E' : m?.score ?? '', 'aria-label': `${s.name}, ${w.title}`, title: m?.comment ?? '' })
      // Type a number, M for missing or E for excused. Enter moves down the column.
      box.addEventListener('change', guard(async () => {
        const v = box.value.trim().toUpperCase()
        await api(`/work/${w.id}/marks`, 'PATCH', { studentId: s.id, comment: m?.comment, ...(v === 'M' ? { flag: 'missing' } : v === 'E' ? { flag: 'excused' } : { score: v }) })
        await state.show()
      }))
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const col = [...document.querySelectorAll(`[data-work="${w.id}"] input`)]; col[col.indexOf(box) + 1]?.focus() } })
      return h('td', { 'data-work': w.id }, box)
    }
    const addWork = () => { const d = dialog('New assignment', form([field('Title', input('title', { required: true })), field('Category', select('categoryId', book.categories.map((c) => [c.id, c.name]), book.categories[0]?.id)), field('Due', input('due', { type: 'date', required: true, value: today() })), field('Points', input('points', { type: 'number', value: 20, min: 1 }))], 'Add', async (v) => { await api(`/classes/${classId}/work`, 'POST', { ...v, points: Number(v.points) }); d.close(); await state.show() })) }
    const openWork = (w) => { const d = dialog(w.title, h('div', { class: 'stack' }, h('p', {}, `${w.category} · ${w.points} points · due ${w.due}`), w.returned ? badge('returned to students', 'good') : h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(async () => { await api(`/work/${w.id}/return`, 'POST', {}); d.close(); toast('Returned'); await state.show() }) }, 'Return to students'), h('button', { onclick: guard(async () => { await api('/work/' + w.id, 'DELETE'); d.close(); await state.show() }) }, 'Delete')))) }
    const addStudent = () => { const d = dialog('Add student', form([field('Name', input('name', { required: true })), field('Family email', input('email', { type: 'email' }))], 'Add', async (v) => { await api(`/classes/${classId}/students`, 'POST', v); d.close(); await state.show() })) }
    return [head('Marks', pick, h('button', { onclick: () => downloadCsv('grades.csv', [['student', 'percent', 'letter'], ...book.students.map((s) => [s.name, s.percent ?? '', s.letter])]) }, 'Export CSV'), h('button', { onclick: addStudent }, 'Add student'), h('button', { class: 'primary', onclick: addWork }, 'New assignment')),
      h('p', { class: 'muted' }, 'Type a mark, M for missing or E for excused. Nothing is visible to families until you return the work.'),
      h('div', { class: 'sheet' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Student'), book.work.map((w) => h('th', {}, h('button', { class: 'ghost col', onclick: () => openWork(w) }, w.title, h('small', {}, `/${w.points}${w.returned ? ' ✓' : ''}`)))), h('th', {}, 'Grade'))),
        h('tbody', {}, book.students.map((s) => h('tr', {}, h('th', {}, h('a', { href: '/?report=' + s.token, target: '_blank' }, s.name)), book.work.map((w) => cell(s, w)), h('td', {}, h('b', { class: 'grade g' + s.letter }, s.letter), ' ', s.percent ?? ''))))))]
  } },
  register: { label: 'Register', async render(state) {
    const { pick, book } = await current(state)
    if (!book) return nothing('Register')
    const date = state.date ?? today()
    const marked = await api(`/classes/${classId}/attendance?date=${date}`)
    const chosen = Object.fromEntries(book.students.map((s) => [s.id, marked.find((m) => m.studentId === s.id)?.state ?? 'present']))
    const when = h('input', { type: 'date', value: date, max: today(), style: 'width:auto', 'aria-label': 'Date', onchange: (e) => { state.date = e.target.value; state.show() } })
    const row = (s) => { const group = h('div', { class: 'row' }, ['present', 'late', 'absent'].map((v) => h('button', { class: chosen[s.id] === v ? 'on ' + v : v, onclick: () => { chosen[s.id] = v; for (const b of group.children) b.className = b.textContent === v ? 'on ' + v : b.textContent } }, v))); return h('div', { class: 'card row between' }, h('b', {}, s.name), h('span', { class: 'muted' }, `${s.absences} absences`), group) }
    return [head('Register', pick, when, h('button', { class: 'primary', onclick: guard(async () => { await api(`/classes/${classId}/attendance`, 'POST', { date, marks: chosen }); toast('Register saved'); await state.show() }) }, 'Save register')), h('div', { class: 'stack' }, book.students.map(row))]
  } },
  classes: { label: 'Classes', async render(state) {
    const [{ classes, book, pick }, people] = await Promise.all([current(state), api('/people')])
    const boss = state.me.role === 'owner'
    const edit = (c) => { const d = dialog(c ? c.name : 'New class', form([field('Name', input('name', { required: true, value: c?.name })), field('Teacher', select('teacherId', [['', 'Not assigned'], ...people.map((p) => [p.id, p.name])], c?.teacherId ?? ''))], 'Save', async (v) => { await api('/classes' + (c ? '/' + c.id : ''), c ? 'PATCH' : 'POST', v); d.close(); await state.show() })) }
    return [head('Classes', boss && h('button', { class: 'primary', onclick: () => edit() }, 'New class')), table(['Class', 'Teacher', 'Students'], classes.map((c) => tr([c.name, c.teacher ?? '—', c.students], boss ? () => edit(c) : null)), 'No classes yet.'),
      book && h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, 'How the grade is weighted'), pick), form(book.categories.map((c) => field(`${c.name} %`, input(c.id, { type: 'number', min: 0, max: 100, value: c.weight }))), 'Save weights', async (v) => { await api(`/classes/${classId}/weights`, 'PATCH', { weights: Object.fromEntries(Object.entries(v).map(([k, n]) => [k, Number(n)])) }); toast('Saved'); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'School'), form([field('Name', input('school', { value: state.data.school, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function report(token) {
  const r = await api('/public/report/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, r.school), h('h1', {}, r.name), h('button', { onclick: () => print() }, 'Print'),
    r.classes.map((c) => h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, c.name), h('b', { class: 'grade big g' + c.letter }, c.letter)), h('p', { class: 'muted' }, `${c.percent ?? 'No marks yet'}${c.percent == null ? '' : '%'} · ${c.absences} absences`),
      table(['Work', 'Due', 'Mark', 'Comment'], c.work.map((w) => tr([w.title, w.due, w.flag === 'missing' ? 'Missing' : w.flag === 'excused' ? 'Excused' : `${w.score ?? '—'}/${w.points}`, w.comment])), 'Nothing returned yet.')))))
}

const token = new URLSearchParams(location.search).get('report')
const { show } = shell({ root, appName: 'Gradebook Nine', screens, load: async () => { const s = await api('/settings'); return { title: s.school, ...s } } })
guard(() => (token ? report(token) : show()))()
