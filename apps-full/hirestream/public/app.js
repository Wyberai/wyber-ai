import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const COLUMNS = [['applied', 'Applied'], ['screen', 'Screening'], ['interview', 'Interview'], ['offer', 'Offer'], ['hired', 'Hired']]
let jobId = ''

async function move(state, id, stage) {
  const reason = stage === 'rejected' ? prompt('Why? Only your team sees this.') : undefined
  if (stage === 'rejected' && !reason) return false
  await api('/candidates/' + id, 'PATCH', { stage, reason })
  await state.show()
  return true
}

async function openCandidate(state, id) {
  const [c, people] = await Promise.all([api('/candidates/' + id), api('/people')])
  const again = async () => { d.close(); await state.show(); await openCandidate(state, id) }
  const mine = c.scores.find((s) => s.userId === state.me.id)
  const finished = ['hired', 'rejected'].includes(c.stage)
  const stage = select('stage', [...COLUMNS, ['rejected', 'Rejected']], c.stage)
  stage.addEventListener('change', guard(async () => { if (await move(state, id, stage.value)) { d.close(); await openCandidate(state, id) } }))
  const d = dialog(c.name, h('div', { class: 'stack' },
    h('p', {}, `${c.job} · ${c.source} · applied ${new Date(c.applied).toLocaleDateString()}`),
    h('p', { class: 'muted' }, [c.email, c.phone].filter(Boolean).join(' · ')),
    !!c.link && h('a', { href: c.link, target: '_blank', rel: 'noopener noreferrer' }, c.link),
    !!c.letter && h('p', { class: 'pre' }, c.letter),
    c.stage === 'hired' ? badge('hired', 'good') : field('Stage', stage),
    !!c.reason && h('p', { class: 'muted' }, 'Rejected: ' + c.reason),
    h('h3', {}, 'Scorecards', c.rating ? ` · average ${c.rating} of 5` : ''),
    c.hidden > 0 && h('p', { class: 'muted' }, `${c.hidden} colleague scorecard(s) appear after you add yours.`),
    c.scores.map((s) => h('div', { class: 'card' }, h('b', {}, `${s.who}: ${s.rating}/5`), h('p', { class: 'pre' }, s.notes))),
    form([field('Your rating', select('rating', [[5, '5 · strong yes'], [4, '4 · yes'], [3, '3 · unsure'], [2, '2 · no'], [1, '1 · strong no']], String(mine?.rating ?? 3))), field('Why', h('textarea', { name: 'notes', rows: 3, required: true }, mine?.notes ?? ''))], mine ? 'Update my scorecard' : 'Save scorecard', async (v) => { await api(`/candidates/${id}/score`, 'POST', { ...v, rating: Number(v.rating) }); await again() }),
    h('h3', {}, 'Interviews'), c.interviews.map((i) => h('div', { class: 'row between' }, `${i.date} ${clock(i.start)} · ${i.interviewer} · ${i.place}`, h('button', { class: 'ghost', onclick: guard(async () => { await api('/interviews/' + i.id, 'DELETE'); await again() }) }, 'Cancel'))),
    !finished && form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', required: true })), field('Time', input('time', { type: 'time', required: true, value: '10:00' })), field('Minutes', input('minutes', { type: 'number', value: 45, min: 15, step: 15 }))), field('Interviewer', select('userId', people.map((p) => [p.id, p.name]), state.me.id)), field('Where', input('place', { placeholder: 'Room or video link' }))],
      'Book interview', async (v) => { const [a, b] = v.time.split(':').map(Number); await api(`/candidates/${id}/interviews`, 'POST', { ...v, start: a * 60 + b, minutes: Number(v.minutes) }); await again() }),
    state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm(`Erase everything held about ${c.name}? This cannot be undone.`)) return; await api('/candidates/' + id, 'DELETE'); d.close(); await state.show() }) }, 'Erase this person’s data')))
}

const screens = {
  pipeline: { label: 'Pipeline', async render(state) {
    const [jobs, list] = await Promise.all([api('/jobs'), api('/candidates')])
    const shown = list.filter((c) => !jobId || c.jobId === jobId)
    const picker = select('job', [['', 'All jobs'], ...jobs.map((j) => [j.id, j.title])], jobId)
    picker.addEventListener('change', () => { jobId = picker.value; state.show() })
    picker.setAttribute('aria-label', 'Job')
    picker.style.width = 'auto'
    const columns = COLUMNS.map(([key, label]) => {
      const here = shown.filter((c) => c.stage === key)
      return h('section', {
        class: 'stream',
        ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('over') },
        ondragleave: (e) => e.currentTarget.classList.remove('over'),
        ondrop: guard(async (e) => { e.preventDefault(); await move(state, e.dataTransfer.getData('text'), key) }),
      }, h('h3', {}, `${label} · ${here.length}`), here.map((c) => h('button', { class: 'person', draggable: key === 'hired' ? null : 'true', ondragstart: (e) => e.dataTransfer.setData('text', c.id), onclick: guard(() => openCandidate(state, c.id)) }, h('b', {}, c.name), h('span', { class: 'muted' }, c.job), h('span', { class: 'muted' }, c.source + (c.scoreCount ? ` · ${c.scoreCount} scorecard(s)` : '')))))
    })
    const add = () => { const d = dialog('Add a candidate', form([field('Job', select('jobId', jobs.map((j) => [j.id, j.title]), jobId || jobs[0]?.id)), field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Source', input('source', { value: 'Referral' }))], 'Add', async (v) => { await api('/candidates', 'POST', v); d.close(); await state.show() })) }
    const rejected = shown.filter((c) => c.stage === 'rejected')
    return [head('Pipeline', picker, h('button', { class: 'primary', onclick: add }, 'Add candidate')), h('div', { class: 'streams' }, columns),
      rejected.length > 0 && h('details', {}, h('summary', {}, `Rejected (${rejected.length})`), table(['Name', 'Job', 'Reason'], rejected.map((c) => tr([c.name, c.job, c.reason], guard(() => openCandidate(state, c.id)))), ''))]
  } },
  jobs: { label: 'Jobs', async render(state) {
    const jobs = await api('/jobs')
    const edit = (j) => {
      if (state.me.role !== 'owner') return
      const d = dialog(j ? j.title : 'New job', form([field('Title', input('title', { required: true, value: j?.title })), field('Team', input('team', { value: j?.team })), field('Location', input('location', { value: j?.location })), field('Description', h('textarea', { name: 'description', rows: 8, required: true }, j?.description ?? '')), field('Status', select('status', [['draft', 'Draft'], ['open', 'Open on careers page'], ['closed', 'Closed']], j?.status ?? 'draft'))], 'Save job', async (v) => { await api('/jobs' + (j ? '/' + j.id : ''), j ? 'PATCH' : 'POST', v); d.close(); await state.show() }))
    }
    return [head('Jobs', h('a', { href: '/?careers', target: '_blank' }, 'Careers page'), state.me.role === 'owner' && h('button', { class: 'primary', onclick: () => edit() }, 'New job')),
      table(['Title', 'Team', 'Location', 'Status', 'In progress', 'Applied'], jobs.map((j) => tr([j.title, j.team, j.location, badge(j.status, j.status === 'open' ? 'good' : ''), j.active, j.total], () => edit(j))), 'Create your first job.')]
  } },
  interviews: { label: 'Interviews', async render(state) {
    const rows = await api('/interviews')
    return [head('Interviews'), table(['Date', 'Time', 'Candidate', 'Job', 'With', 'Where'], rows.map((i) => tr([i.date, clock(i.start), i.candidate, i.job, i.interviewer, i.place], guard(() => openCandidate(state, i.candidateId)))), 'No interviews booked. Book one from a candidate.')]
  } },
  reports: { label: 'Reports', async render() {
    const r = await api('/report')
    return [head('Reports'), h('div', { class: 'stats' }, stat('Candidates', r.candidates), stat('In progress', r.inProgress), stat('Hired', r.hired), stat('Days to hire', r.daysToHire ?? '—')),
      h('div', { class: 'split' }, bars('By stage', r.byStage), bars('Where they come from', r.bySource), bars('Hires by source', r.hiresBySource), bars('Reasons for rejection', r.byReason))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Careers page'), form([field('Company name', input('company', { value: state.data.company, required: true })), field('About you', h('textarea', { name: 'about', rows: 3 }, state.data.about))], 'Save', async (v) => { await api('/settings', 'PATCH', v); toast('Saved'); await state.show() })), await adminCards(state.show))]
  } },
}

async function careers() {
  const c = await api('/public/careers')
  document.title = 'Work at ' + c.company
  const apply = (j) => {
    const d = dialog('Apply: ' + j.title, form([field('Name', input('name', { required: true, autocomplete: 'name' })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { type: 'tel' })), field('Link to your work or CV', input('link', { type: 'url' })), field('Why this role?', h('textarea', { name: 'letter', rows: 5 })), h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'consent', required: true }), 'Keep my details to consider this application')], 'Send application', async (v) => { await api('/public/apply', 'POST', { ...v, consent: !!v.consent, jobId: j.id }); d.close(); toast('Application sent. Thank you.') }))
  }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, 'Work at ' + c.company), h('p', {}, c.about),
    c.jobs.length ? c.jobs.map((j) => h('article', { class: 'card job' }, h('h2', {}, j.title), h('div', { class: 'muted' }, [j.team, j.location].filter(Boolean).join(' · ')), h('p', { class: 'pre' }, j.description), h('div', {}, h('button', { class: 'primary', onclick: () => apply(j) }, 'Apply')))) : h('p', { class: 'card muted' }, 'No open roles just now.')))
}

const { show } = shell({ root, appName: 'Hirestream', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (new URLSearchParams(location.search).has('careers') ? careers() : show()))()
