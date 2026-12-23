import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'warn', taken: 'good', done: 'good', cancelled: 'bad' }
const dash = () => h('div', { class: 'dash' }, h('span', {}, '🏃'), h('i'))

async function boardPage() {
  const d = await api('/public/board')
  swap(root, h('div', { class: 'page stack' }, dash(), h('h1', {}, d.service), h('p', {}, `Small jobs, done today. From ${money(d.lowest, d.currency)}.`), h('div', { class: 'jobs' }, d.jobs.map((j) => h('article', { class: 'card stack' }, h('b', { class: 'price' }, money(j.price, d.currency)), h('h2', {}, j.title), h('small', {}, `${j.area} · by ${j.by_time}`), h('p', {}, j.details)))), h('div', { class: 'split' }, h('div', { class: 'card' }, h('h2', {}, 'Post a job'), form([field('Job', input('title', { required: true })), field('Details', input('details', { required: true })), h('div', { class: 'row' }, field('Area', input('area', { required: true })), field('Done by', input('by_time', { type: 'time', value: '18:00' }))), field('Full address (only the runner sees it)', input('address', { required: true })), h('div', { class: 'row' }, field('You pay', input('price', { type: 'number', step: '0.01', required: true })), field('Shopping money, up to', input('spend', { type: 'number', step: '0.01', value: 0 }))), h('div', { class: 'row' }, field('Name', input('poster', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Post it', async (v) => { const r = await api('/public/post', 'POST', { ...v, price: toCents(v.price), spend: toCents(v.spend) }); location.search = '?job=' + r.token })), h('div', { class: 'card' }, h('h2', {}, 'Run errands'), form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Area', input('area', { required: true }))], 'Sign up', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?run=' + r.token })))))
}
async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const send = async (body) => jobPage(token, await api('/public/job/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, dash(), h('div', { class: 'card stack' }, h('p', {}, j.service), h('h1', {}, j.ref), badge(j.state, tone[j.state]), h('b', {}, j.title), h('p', {}, j.details), h('small', {}, `${j.address} · by ${j.by_time}`), h('p', {}, `${money(j.price, j.currency)}${j.receipt ? ` + ${money(j.receipt, j.currency)} shopping` : ''}`), j.runner && h('p', {}, `${j.runner.name}${j.runner.stars ? ` · ${j.runner.stars}★` : ''} (${j.runner.done} done)`), ['open', 'taken'].includes(j.state) && h('div', {}, h('small', {}, 'Give this to the runner when the job is done'), h('div', { class: 'code' }, j.code)), j.state === 'done' && !j.stars && h('div', { class: 'row' }, [1, 2, 3, 4, 5].map((n) => h('button', { onclick: guard(() => send({ action: 'rate', stars: n })) }, `${n}★`))), j.stars && h('p', {}, `You gave ${j.stars}★`), j.problem && h('p', {}, `Reported: ${j.problem}`), j.state === 'open' && h('button', { onclick: guard(async () => { if (confirm('Cancel the job?')) await send({ action: 'cancel' }) }) }, 'Cancel'), ['taken', 'done'].includes(j.state) && !j.problem && form([field('Something wrong?', input('problem', { required: true }))], 'Report', (v) => send({ action: 'problem', ...v })))))
}
async function runnerPage(token, given) {
  const d = given ?? await api('/public/runner/' + token)
  const send = async (body) => runnerPage(token, await api('/public/runner/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.service), h('h1', {}, d.name), !d.approved && badge('We are checking your details', 'warn'), h('div', { class: 'row' }, stat('Done', d.done), stat('Rating', d.stars ? `${d.stars}★` : 'none yet'), stat('Owed to you', money(d.owed, d.currency))), d.current.map((j) => h('article', { class: 'card stack' }, h('h2', {}, `${j.ref} ${j.title}`), h('p', {}, j.details), h('b', {}, `${j.address} · ${j.poster} · by ${j.by_time}`), j.spend > 0 && h('small', {}, `Spend up to ${money(j.spend, d.currency)}; keep the receipt`), form([h('div', { class: 'row' }, field('Their code', input('code', { required: true })), j.spend ? field('You spent', input('receipt', { type: 'number', step: '0.01', value: 0 })) : null)], 'Done', (v) => send({ action: 'done', job: j.id, code: v.code, receipt: toCents(v.receipt || 0) })), h('button', { onclick: guard(async () => { if (confirm('Give it back? It counts against you.')) await send({ action: 'drop', job: j.id }) }) }, 'I cannot do it'))), h('div', { class: 'jobs' }, d.board.map((j) => h('article', { class: 'card stack' }, h('b', { class: 'price' }, money(j.take, d.currency)), h('h2', {}, j.title), h('small', {}, `${j.area} · by ${j.by_time}`), h('p', {}, j.details), h('button', { class: 'primary', disabled: d.current.length > 0, onclick: guard(() => send({ action: 'claim', job: j.id })) }, 'Take it'))))))
}

const screens = {
  jobs: { label: 'Jobs', async render(state) {
    const d = await api('/desk')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const owner = state.me.role === 'owner'
    return [head('Jobs', h('a', { href: '/?board', target: '_blank' }, 'Public board')), stat('Fees earned', money(d.earned, d.currency)), table(['Ref', 'Job', 'Area', 'Price', 'Runner', 'State', ''], d.jobs.map((j) => tr([j.ref, j.problem ? `${j.title} — ${j.problem}` : j.title, j.area, money(j.price, d.currency), j.runner_name, badge(j.problem ? 'problem' : j.state, j.problem ? 'bad' : tone[j.state]), h('div', { class: 'row' }, j.problem && owner && [h('button', { onclick: guard(() => post(`/jobs/${j.id}/resolve`, { cancel: true })) }, 'Refund'), h('button', { onclick: guard(() => post(`/jobs/${j.id}/resolve`, {})) }, 'Stands')], j.state === 'done' && !j.paid && !j.problem && h('button', { class: 'primary', onclick: guard(() => post(`/jobs/${j.id}/paid`)) }, 'Pay runner'))])), 'No jobs yet.')]
  } },
  runners: { label: 'Runners', async render(state) {
    const d = await api('/desk')
    return [head('Runners'), table(['Name', 'Email', 'Area', 'Done', 'Rating', 'Dropped', ''], d.runners.map((r) => tr([r.name, r.email, r.area, r.done, r.stars ? `${r.stars}★` : '', r.drops, h('button', { class: r.approved ? '' : 'primary', onclick: guard(async () => { await api(`/runners/${r.id}/approve`, 'POST', { on: !r.approved }); await state.show() }) }, r.approved ? 'Stop' : 'Approve')])), 'No runners yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Service'), form([field('Name', input('service', { value: s.service, required: true })), h('div', { class: 'row' }, field('Fee %', input('fee', { type: 'number', value: s.fee })), field('Lowest price, cents', input('lowest', { type: 'number', value: s.lowest })), field('Claim lasts, hours', input('claimHours', { type: 'number', value: s.claimHours })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Errandly', screens, load: async () => { const s = await api('/settings'); return { title: s.service, ...s } } })
guard(() => (q.has('board') ? boardPage() : q.has('job') ? jobPage(q.get('job')) : q.has('run') ? runnerPage(q.get('run')) : app.show()))()
