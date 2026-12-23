import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
let current = null
const tone = { assessed: '', writing: 'warn', active: 'good', completed: '' }
const ring = (pct) => h('span', { class: 'ring', style: `--p:${pct ?? 0}`, 'aria-label': pct == null ? 'not started' : pct + '% adherence' }, h('b', {}, pct == null ? '–' : pct + '%'))
// A day per block: a title line, then "Exercise | sets | reps".
const parseDays = (s) => s.split(/\n\s*\n/).filter((b) => b.trim()).map((b) => { const [name, ...rows] = b.trim().split('\n'); return { name, exercises: rows.map((r) => { const [n, sets, reps] = r.split('|').map((x) => x.trim()); return { name: n, sets: Number(sets || 3), reps: Number(reps || 8) } }) } })
const sample = 'Lower\nBack squat | 3 | 5\nRomanian deadlift | 3 | 8\n\nUpper\nBench press | 3 | 5\nOne arm row | 3 | 10'

async function clientScreen(state) {
  const c = await api('/clients/' + current)
  const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
  const writeIt = () => { const d = dialog('Write a programme', form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Weeks', input('weeks', { type: 'number', value: 6 }))), field('Days, blank line between each', h('textarea', { name: 'days', rows: 10 }, sample))], 'Save', async (v) => { await api('/programmes', 'POST', { client: c.id, name: v.name, weeks: Number(v.weeks), days: parseDays(v.days) }); d.close(); await state.show() })) }
  return [head(c.name, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Clients'), h('a', { href: '/?me=' + c.token, target: '_blank' }, 'Their page'), c.screened && !c.needsClearance && h('button', { class: 'primary', onclick: writeIt }, 'Write programme')), h('p', {}, c.goal),
    !c.screened && h('div', { class: 'card' }, 'Waiting for their health screen. Send them their page.'),
    c.needsClearance && h('div', { class: 'card stack' }, badge(`${c.flags} health flag(s)`, 'bad'), form([field('Cleared to train by (e.g. GP letter)', input('from', { required: true }))], 'Record clearance', (v) => post(`/clients/${c.id}/clearance`, v))),
    c.cleared && h('small', {}, 'Clearance: ' + c.cleared),
    c.programmes.map((p) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, ring(p.progress.adherence), h('h2', {}, p.name), badge(p.stage, tone[p.stage]), p.stage === 'writing' && h('button', { class: 'primary', onclick: guard(() => post(`/programmes/${p.id}/start`)) }, 'Start'), p.stage === 'active' && h('button', { onclick: guard(() => post(`/programmes/${p.id}/finish`)) }, 'Finish')),
      p.days.map((d) => h('p', {}, h('b', {}, d.name + ': '), d.exercises.map((e) => `${e.name} ${e.sets}×${e.reps}`).join(', '))),
      Object.keys(p.progress.best).length > 0 && table(['Exercise', 'Started at', 'Best'], Object.entries(p.progress.best).map(([n, b]) => tr([n, `${b.first} kg`, `${b.best} kg`])), ''),
      p.logs.map((l) => h('small', {}, `${l.date} · ${p.days[l.day].name} · effort ${l.effort}/10 ${l.note}`))))]
}

const screens = {
  clients: { label: 'Clients', async render(state) {
    if (current) return clientScreen(state)
    const d = await api('/studio')
    const add = () => { const x = dialog('New client', form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Goal', input('goal'))], 'Add', async (v) => { const r = await api('/clients', 'POST', v); x.close(); current = r.id; await state.show() })) }
    return [head('Clients', h('button', { class: 'primary', onclick: add }, 'New client')), h('div', { class: 'squad' }, d.clients.map((c) => h('button', { class: 'athlete', onclick: guard(async () => { current = c.id; await state.show() }) }, ring(c.programme?.adherence), h('b', {}, c.name), h('small', {}, c.programme?.name ?? 'no programme'), c.needsClearance ? badge('needs clearance', 'bad') : !c.screened ? badge('not screened', 'warn') : badge(c.stage, tone[c.stage])))), !d.clients.length && h('p', { class: 'muted' }, 'Add your first client.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Studio'), form([field('Name', input('studio', { value: state.data.studio, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  const send = async (body) => { await mePage(token, await api('/public/me/' + token, 'POST', body)); toast('Saved') }
  const screen = () => h('form', { class: 'card stack', onsubmit: guard(async (e) => { e.preventDefault(); const f = new FormData(e.target); const answers = m.questions.map((_, i) => f.get('q' + i)); if (answers.some((a) => a == null)) return toast('Answer every question', 'bad'); await send({ answers: answers.map((a) => a === 'yes'), goal: f.get('goal') }) }) }, h('h2', {}, 'Health screen'), m.questions.map((q, i) => h('fieldset', {}, h('legend', {}, q), ['no', 'yes'].map((v) => h('label', {}, h('input', { type: 'radio', name: 'q' + i, value: v }), ` ${v} `)))), field('What do you want from training?', input('goal', { value: m.goal })), h('button', { class: 'primary' }, 'Send'))
  const session = (day, i) => { const done = m.programme.doneToday.includes(i); return h('form', { class: 'card stack', onsubmit: guard(async (e) => { e.preventDefault(); const sets = [...e.target.querySelectorAll('.set')].map((r) => { const [kg, reps] = r.querySelectorAll('input'); return { exercise: r.dataset.ex, kg: Number(kg.value || 0), reps: Number(reps.value || 0) } }); await send({ programme: m.programme.id, day: i, sets, effort: Number(new FormData(e.target).get('effort')), note: new FormData(e.target).get('note') }) }) }, h('h2', {}, day.name), done ? badge('done today', 'good') : [day.exercises.map((ex) => Array.from({ length: ex.sets }, (_, s) => h('div', { class: 'set', 'data-ex': ex.name }, h('span', {}, `${ex.name} · set ${s + 1} (${ex.reps})`), h('input', { type: 'number', step: '0.5', min: 0, placeholder: 'kg', 'aria-label': 'kg' }), h('input', { type: 'number', min: 0, placeholder: 'reps', 'aria-label': 'reps' })))), field('Effort 1–10', input('effort', { type: 'number', min: 1, max: 10, value: 7 })), field('Note', input('note')), h('button', { class: 'primary' }, 'Log session')]) }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.studio), h('h1', {}, m.name), !m.screened ? screen() : m.waiting ? h('div', { class: 'card' }, h('p', {}, 'Thank you. Your coach needs a clearance from a health professional before you start.')) : m.programme ? [h('div', { class: 'row' }, ring(m.programme.progress.adherence), h('b', {}, m.programme.name)), m.programme.days.map(session)] : h('p', {}, 'Your coach is writing your programme.'), m.screened && h('details', {}, h('summary', {}, 'Health changed? Fill the screen again'), screen())))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Fitplan Studio', screens, load: async () => { const s = await api('/settings'); return { title: s.studio, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
