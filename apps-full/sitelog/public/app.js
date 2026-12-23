import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, when, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
const today = () => new Date().toLocaleDateString('en-CA')
const tone = { open: 'bad', fixed: 'warn', closed: 'good', 'signed off': 'good', 'actions open': 'bad', walked: 'warn', urgent: 'bad', high: 'warn', normal: '' }

// Photos are shrunk in the browser so they stay small.
const shrink = (file) => new Promise((done, fail) => {
  const img = new Image()
  img.onload = () => { const k = Math.min(1, 800 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); done(c.toDataURL('image/jpeg', .6)) }
  img.onerror = () => fail(new Error('That file is not a picture'))
  img.src = URL.createObjectURL(file)
})

async function openDefect(state, n) {
  const d0 = await api('/defects/' + n)
  const again = async () => { d.close(); await state.show(); await openDefect(state, n) }
  const move = (action, note) => guard(async () => { await api(`/defects/${n}/move`, 'POST', { action, note }); await again() })
  const file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', 'aria-label': 'Add photo', onchange: guard(async () => { if (!file.files[0]) return; await api(`/defects/${n}/photo`, 'POST', { data: await shrink(file.files[0]) }); await again() }) })
  const boss = state.me.role === 'owner'
  const d = dialog(`Defect ${d0.n}`, h('div', { class: 'stack' }, h('p', {}, d0.what), h('div', { class: 'row' }, badge(d0.state, tone[d0.state]), badge(d0.priority, tone[d0.priority]), h('span', {}, `${d0.trade} · due ${d0.due}`)), !!d0.fix_note && h('p', {}, 'Done: ' + d0.fix_note),
    h('div', { class: 'photos' }, d0.photos.map((p) => h('figure', {}, h('img', { src: p.data, alt: p.stage + ' photo' }), h('figcaption', {}, `${p.stage} · ${p.who}`)))), d0.state !== 'closed' && field('Add a photo', file),
    d0.state === 'open' && form([field('What was done', input('note', { required: true }))], 'Mark fixed', async (v) => { await api(`/defects/${n}/move`, 'POST', { action: 'fixed', note: v.note }); await again() }),
    boss && d0.state === 'fixed' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: move('close') }, 'Close it'), h('button', { onclick: move('reopen') }, 'Not good enough'))))
}

async function openInspection(state, id) {
  const i = await api('/inspections/' + id)
  const locked = i.stage === 'signed off'
  const again = async () => { d.close(); await state.show(); await openInspection(state, id) }
  const answer = (r, outcome) => guard(async () => { const note = outcome === 'fail' ? prompt('What failed?', r.note) : ''; if (note === null) return; await api(`/inspections/${id}/answer`, 'POST', { position: r.position, outcome, note }); await again() })
  const d = dialog(`${i.name} · ${i.area}`, h('div', { class: 'stack' }, h('p', { class: 'muted' }, `${i.date} · ${i.inspector ?? 'no inspector'}`), badge(i.stage, tone[i.stage]), locked && h('p', {}, `Signed off by ${i.signed_by}, ${when(i.signed_at)}`),
    h('ul', { class: 'checks' }, i.results.map((r) => h('li', { class: r.outcome ?? '' }, h('span', {}, r.label, !!r.note && h('small', {}, ' — ' + r.note)), locked ? badge(r.outcome, r.outcome === 'fail' ? 'bad' : 'good') : h('span', { class: 'row' }, [['pass', '✓'], ['fail', '✗'], ['na', 'n/a']].map(([o, sign]) => h('button', { class: r.outcome === o ? 'on' : '', 'aria-label': `${r.label}: ${o}`, onclick: answer(r, o) }, sign)))))),
    h('h3', {}, 'Defects'), table(['#', 'What', 'Trade', 'State'], i.defects.map((x) => tr([x.n, x.what, x.trade, badge(x.state, tone[x.state])], guard(async () => { d.close(); await openDefect(state, x.n) }))), 'None raised.'),
    !locked && h('details', {}, h('summary', {}, 'Raise a defect'), form([field('What is wrong', input('what', { required: true })), h('div', { class: 'row' }, field('Trade', input('trade', { required: true })), field('Priority', select('priority', [['urgent', 'Urgent, 1 day'], ['high', 'High, 7 days'], ['normal', 'Normal, 21 days']], 'high')))], 'Raise', async (v) => { await api(`/inspections/${id}/defects`, 'POST', v); await again() })),
    !locked && state.me.role === 'owner' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/inspections/${id}/signoff`, 'POST', {}); toast('Signed off'); await again() }) }, 'Sign off'), locked && h('button', { onclick: () => print() }, 'Print record')))
}

const screens = {
  inspections: { label: 'Inspections', async render(state) {
    const [rows, templates] = await Promise.all([api('/inspections'), api('/templates')])
    const add = () => { const d = dialog('Schedule an inspection', form([field('Checklist', select('templateId', templates.map((t) => [t.id, t.name]), templates[0]?.id)), field('Area', input('area', { required: true })), field('Date', input('date', { type: 'date', value: today() })), field('Inspector', select('inspectorId', [['', 'Anyone'], ...state.data.people.map((p) => [p.id, p.name])], state.me.id))], 'Schedule', async (v) => { await api('/inspections', 'POST', v); d.close(); await state.show() })) }
    return [head('Inspections', h('button', { class: 'primary', onclick: add }, 'Schedule')), h('div', { class: 'boards' }, rows.map((i) => h('button', { class: 'clip', onclick: guard(() => openInspection(state, i.id)) }, h('small', {}, i.date), h('b', {}, i.area), h('span', {}, i.name), badge(i.stage, tone[i.stage]), i.open > 0 && h('em', {}, `${i.open} open`)))), !rows.length && h('p', { class: 'muted' }, 'Schedule your first walk.')]
  } },
  defects: { label: 'Defects', async render(state) {
    const rows = await api('/defects')
    return [head('Defects', h('button', { onclick: () => downloadCsv('defects.csv', [['number', 'area', 'what', 'trade', 'priority', 'due', 'state'], ...rows.map((d) => [d.n, d.area, d.what, d.trade, d.priority, d.due, d.state])]) }, 'Export CSV')), table(['#', 'Area', 'What', 'Trade', 'Due', 'Photos', 'State'], rows.map((d) => tr([d.n, d.area, d.what, d.trade, badge(d.due, d.overdue ? 'bad' : ''), d.photos, badge(d.state, tone[d.state])], guard(() => openDefect(state, d.n)))), 'No defects.')]
  } },
  diary: { label: 'Site diary', async render(state) {
    const rows = await api('/diary')
    return [head('Site diary'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Day', input('date', { type: 'date', value: today(), max: today() })), field('Weather', input('weather', { required: true })), field('People on site', input('workers', { type: 'number', required: true }))), field('What happened', h('textarea', { name: 'note', rows: 3, required: true }))], 'Add entry', async (v) => { await api('/diary', 'POST', { ...v, workers: Number(v.workers) }); await state.show() })), h('p', { class: 'muted' }, 'Entries cannot be changed once saved. Add another to correct one.'), rows.map((e) => h('article', { class: 'card stack' }, h('b', {}, `${e.date} · ${e.weather} · ${e.workers} on site`), h('p', {}, e.note), h('small', { class: 'muted' }, `${e.who}, written ${when(e.at)}`)))]
  } },
  lists: { label: 'Checklists', owner: true, async render(state) {
    const rows = await api('/templates')
    return [head('Checklists'), rows.map((t) => h('details', { class: 'card' }, h('summary', {}, t.name), h('ul', {}, t.checks.map((c) => h('li', {}, c))))), h('div', { class: 'card' }, form([field('Name', input('name', { required: true })), field('Checks, one per line', h('textarea', { name: 'checks', rows: 6, required: true }))], 'Add checklist', async (v) => { await api('/templates', 'POST', { name: v.name, checks: v.checks.split('\n').map((x) => x.trim()).filter(Boolean) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Site'), form([field('Name', input('site', { value: state.data.site, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Sitelog', nav: 'side', screens, load: async () => { const [s, people] = await Promise.all([api('/settings'), api('/people')]); return { title: s.site, ...s, people } } })
guard(app.show)()
