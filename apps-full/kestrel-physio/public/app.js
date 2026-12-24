import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, bars, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const slotPick = (slots) => select('slot', slots.map((s) => [`${s.date}|${s.time}|${s.physio}`, `${day(s.date)} ${s.time} · ${s.who}`]))
const split = (v) => { const [date, time, physio] = v.split('|'); return { date, time, physio } }
const stride = () => { const d = h('div', { class: 'stride', 'aria-hidden': 'true' }); d.innerHTML = '<svg viewBox="0 0 600 100"><path pathLength="1" d="M0 80C60 80 80 70 110 62S170 90 200 76 260 40 300 52s60 26 100 6 70-44 110-34 60 4 90-12"/></svg>'; return d }

async function site() {
  const c = await api('/public/clinic')
  const treatment = select('treatment', c.treatments.map((t) => [t.id, t.name]), c.treatments[0].id)
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, c.clinic), h('a', { href: '#treat' }, 'Treatments'), h('a', { href: '#how' }, 'How'), h('a', { href: '#book' }, 'Book')),
    h('section', { class: 'stack-hero' }, h('h1', {}, 'Back to the things you stopped doing'), stride(), h('p', {}, 'Two physiotherapists with a small rehab gym who give you three exercises you will really do.'), h('a', { class: 'cta', href: '#book' }, 'Book an assessment')),
    h('section', { id: 'treat' }, h('h2', {}, 'Treatments'), h('ol', { class: 'rows' }, c.treatments.map((t) => h('li', {}, h('button', { onclick: () => { treatment.value = t.id; document.getElementById('book').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, t.name), h('span', {}, `${t.focus} · ${t.minutes} min`), h('b', {}, money(t.price, c.currency))))))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Assessment', 'A plan you understand', 'Review and progress'].map((x) => h('li', {}, x)))),
    h('section', { id: 'book', class: 'card' }, h('h2', {}, 'Book an assessment'), form([field('Treatment', treatment), field('Time', slotPick(c.slots)), field('What do you want to get back to?', input('goal', { required: true, placeholder: 'Running 5k, lifting my grandchild' })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book it', async (v) => { const r = await api('/public/patients', 'POST', { ...v, ...split(v.slot) }); location.href = `/?me=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Clinic sign-in'), h('span', {}, c.phone))))
}

async function mePage(token, given) {
  const p = given ?? await api('/public/patient/' + token)
  const post = async (body) => mePage(token, await api('/public/patient/' + token, 'POST', body))
  const ticks = p.exercises.map((e) => h('label', { class: 'card ex' }, h('input', { type: 'checkbox', value: e.id, checked: !!p.logged?.done.split(',').includes(e.id) }), h('span', {}, h('strong', {}, `${e.name} · ${e.sets}`), h('small', {}, e.how))))
  const pain = input('pain', { type: 'range', min: 0, max: 10, value: p.logged?.pain ?? 3 }), shown = h('b', {}, String(p.logged?.pain ?? 3))
  pain.addEventListener('input', () => { shown.textContent = pain.value })
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.name), h('p', { class: 'muted' }, `Getting back to: ${p.goal}`),
    p.exercises.length ? h('div', { class: 'stack' }, h('h2', {}, p.logged ? 'Today, saved' : 'Today'), ticks, h('label', {}, 'Pain today, 0 to 10: ', shown, pain), h('button', { class: 'primary', onclick: guard(() => post({ what: 'log', done: ticks.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value), pain: pain.value })) }, 'Save today')) : h('p', { class: 'card muted' }, 'Your exercises appear here after your assessment.'),
    p.progress.pain.length > 0 && h('div', { class: 'card' }, h('p', {}, `All exercises done on ${p.progress.full_days} of the last 14 days.`), bars('Pain by day', p.progress.pain)),
    h('div', { class: 'card stack' }, h('h2', {}, 'Appointments'), p.sessions.map((s) => h('div', { class: 'row between' }, h('span', {}, `${day(s.date)} ${s.time} · ${s.treatment} · ${s.who}`), h('span', { class: 'row' }, badge(s.state, s.state === 'seen' ? 'good' : s.state === 'booked' ? '' : 'bad'), s.state === 'booked' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Cancel?')) await post({ what: 'cancel', session: s.id }) }) }, 'Cancel')))), form([field('Treatment', select('treatment', p.treatments.map((t) => [t.id, t.name]))), field('Time', slotPick(p.slots))], 'Book another', (v) => post({ what: 'book', treatment: v.treatment, ...split(v.slot) }))),
    h('p', { class: 'muted' }, `Sharp or worsening pain: stop and ring ${p.phone}.`)))
}

const admin = () => shell({ root, appName: 'Kestrel Physio', screens: {
  diary: { label: 'Diary', async render(state) {
    const d = await api('/diary')
    return [head('Diary'), d.sessions.map((s) => h('details', { class: 'card', open: state.open === s.id, ontoggle: (e) => { if (e.target.open) state.open = s.id } }, h('summary', {}, `${day(s.date)} ${s.time} · ${s.who} · ${s.name} · ${s.treatment} `, badge(s.state, s.state === 'seen' ? 'good' : '')), s.state === 'booked' && form([field('Clinical note', h('textarea', { name: 'note', rows: 3 })), field('Outcome', select('state', [['seen', 'Seen'], ['missed', 'Did not attend'], ['cancelled', 'Cancelled']]))], 'Save', async (v) => { await api(`/sessions/${s.id}`, 'POST', v); await state.show() }))), !d.sessions.length && h('p', { class: 'muted' }, 'Nothing booked.')]
  } },
  people: { label: 'Patients', async render(state) {
    const d = await api('/diary')
    if (state.who) {
      const p = await api(`/patients/${state.who}`)
      return [head(p.name, h('button', { onclick: () => { state.who = null; state.show() } }, 'All patients')), h('p', { class: 'muted' }, `${p.phone} · ${p.email} · goal: ${p.goal}`), h('div', { class: 'card' }, h('p', {}, `Full days in the last fortnight: ${p.progress.full_days}. Pain: ${p.progress.pain_first ?? 'n/a'} at first, ${p.progress.pain_now ?? 'n/a'} now.`), p.progress.pain.length > 0 && bars('Pain by day', p.progress.pain)), h('div', { class: 'card stack' }, h('h2', {}, 'Plan'), p.exercises.map((e) => h('div', { class: 'row between' }, `${e.name} · ${e.sets}`, h('button', { class: 'ghost', onclick: guard(async () => { await api(`/exercises/${e.id}/stop`, 'POST', {}); await state.show() }) }, 'Stop'))), p.exercises.length < 3 && form([field('Exercise', input('name', { required: true })), field('How to do it', input('how', { required: true })), field('How many', input('sets', { required: true, placeholder: '3 × 10' }))], 'Add to plan', async (v) => { await api(`/patients/${state.who}/exercises`, 'POST', v); await state.show() })), h('div', { class: 'card' }, h('h2', {}, 'Notes'), p.notes.map((n) => h('p', {}, `${day(n.date)}: ${n.note}`)), !p.notes.length && h('p', { class: 'muted' }, 'No notes yet.'))]
    }
    return [head('Patients'), d.patients.map((p) => h('button', { class: 'card', onclick: () => { state.who = p.id; state.show() } }, `${p.name} · ${p.goal}`)), !d.patients.length && h('p', { class: 'muted' }, 'No patients yet.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { const d = await api('/diary'); return [head('Admin'), h('div', { class: 'card' }, h('h2', {}, 'Physios'), d.physios.map((y) => form([field('Name', input('name', { value: y.name }))], 'Rename', async (v) => { await api(`/physios/${y.id}`, 'POST', v); await state.show() }))), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('me')) guard(() => mePage(q.get('me')))()
else guard(site)()
