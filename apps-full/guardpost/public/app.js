import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { low: '', medium: 'warn', high: 'bad' }
const clock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
let reportSite = '', reportDate = new Date().toLocaleDateString('en-CA')

const reportForm = (siteId, after) => form([field('Severity', select('severity', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], 'low')), field('What happened', h('textarea', { name: 'what', rows: 4, required: true }))], 'Log incident', async (v) => { await api('/incidents', 'POST', { ...v, siteId }); toast('Logged'); await after() })

async function manage(state, s) {
  const [pts, link] = await Promise.all([api(`/sites/${s.id}/points`), api(`/sites/${s.id}/link`)])
  const d = dialog(s.name, h('div', { class: 'stack' }, h('p', {}, `Print each code and fix it at its checkpoint.`), table(['#', 'Checkpoint', 'Code'], pts.map((p) => tr([p.seq, p.name, h('code', { class: 'plate' }, p.code)])), 'No checkpoints yet.'), form([field('New checkpoint', input('name', { required: true }))], 'Add', async (v) => { await api(`/sites/${s.id}/points`, 'POST', v); d.close(); await state.show(); await manage(state, s) }), h('a', { href: '/?client=' + link.token, target: '_blank' }, 'Client’s page')))
}

const screens = {
  watch: { label: 'Watch', async render(state) {
    const rows = await api('/sites')
    const boss = state.me.role === 'owner'
    const add = () => { const d = dialog('New site', form([field('Site', input('name', { required: true })), field('Client', input('client', { required: true })), field('Minutes between rounds', input('every', { type: 'number', value: 60 })), field('Standing instructions', h('textarea', { name: 'instructions', rows: 3 }))], 'Add site', async (v) => { await api('/sites', 'POST', { ...v, every: Number(v.every) }); d.close(); await state.show() })) }
    return [head('Watch', boss && h('button', { class: 'primary', onclick: add }, 'New site')), h('div', { class: 'radar' }, rows.map((s) => h('article', { class: 'post' + (s.overdue || (s.guard && s.missed) ? ' alarm' : s.guard ? ' live' : '') }, h('h3', {}, s.name), h('small', {}, s.client), h('p', {}, s.guard ? `${s.guard} on duty` : 'Unmanned'), s.guard && h('p', {}, `${s.rounds} rounds · ${s.missed} missed`), s.guard && h('p', { class: 'due' }, s.overdue ? 'ROUND OVERDUE' : 'next by ' + clock(s.nextDue)), h('div', { class: 'row' }, s.open > 0 && badge(`${s.open} open`, 'bad'), boss && h('button', { onclick: guard(() => manage(state, s)) }, 'Checkpoints'))))), !rows.length && h('p', { class: 'muted' }, 'Add your first site.')]
  } },
  duty: { label: 'On duty', async render(state) {
    const d = await api('/duty')
    if (!d.shift) return [head('On duty'), d.sites.length ? h('div', { class: 'card' }, form([field('Site', select('siteId', d.sites.map((s) => [s.id, s.name]), d.sites[0].id))], 'Start shift', async (v) => { await api('/duty/start', 'POST', v); await state.show() })) : h('p', {}, 'No sites yet.')]
    const s = d.shift
    return [head(s.site), s.instructions && h('p', { class: 'card' }, s.instructions), d.last?.handover && h('p', { class: 'card' }, h('b', {}, `Handover from ${d.last.guard}: `), d.last.handover), h('p', {}, `${s.rounds} rounds done · ${s.missed} missed · next by ${clock(s.nextDue)}`),
      h('ol', { class: 'round' }, s.points.map((p) => h('li', { class: p.done ? 'done' : '' }, p.name))),
      h('div', { class: 'card' }, form([field('Checkpoint code', input('code', { required: true, autocomplete: 'off', autocapitalize: 'characters' }))], 'Check in', async (v) => { const r = await api('/duty/scan', 'POST', v); toast(r.point + ' checked'); await state.show() })),
      h('details', { class: 'card' }, h('summary', {}, 'Report an incident'), reportForm(s.siteId, state.show)),
      h('details', { class: 'card' }, h('summary', {}, 'End shift'), form([field('Handover for the next guard', h('textarea', { name: 'handover', rows: 3, required: true }))], 'End shift', async (v) => { await api('/duty/end', 'POST', v); await state.show() }))]
  } },
  incidents: { label: 'Incidents', async render(state) {
    const [rows, sites] = await Promise.all([api('/incidents'), api('/sites')])
    const open = (i) => () => { const d = dialog(`#${i.n} · ${i.site}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(i.severity, tone[i.severity]), badge(i.stage), h('small', {}, `${i.who}, ${when(i.at)}`)), h('p', {}, i.what), h('ol', {}, i.updates.map((u) => h('li', {}, u.note, h('small', { class: 'muted' }, ` — ${u.who}, ${when(u.at)}`)))), i.stage !== 'closed' && form([field('What was done', h('textarea', { name: 'note', rows: 3, required: true })), field('Move to', select('stage', ['reported', 'attending', 'actioned', 'closed'].slice(['reported', 'attending', 'actioned', 'closed'].indexOf(i.stage)).filter((x) => x !== 'closed' || state.me.role === 'owner').map((x) => [x, x]), i.stage))], 'Update', async (v) => { await api('/incidents/' + i.n, 'POST', v); d.close(); await state.show() }))) }
    const add = () => { const d = dialog('Log incident', h('div', { class: 'stack' }, form([field('Site', select('siteId', sites.map((s) => [s.id, s.name]), sites[0]?.id)), field('Severity', select('severity', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], 'low')), field('What happened', h('textarea', { name: 'what', rows: 4, required: true }))], 'Log', async (v) => { await api('/incidents', 'POST', v); d.close(); await state.show() }))) }
    return [head('Incidents', sites.length > 0 && h('button', { class: 'primary', onclick: add }, 'Log incident')), table(['#', 'When', 'Site', 'Severity', 'What', 'Stage'], rows.map((i) => tr([i.n, when(i.at), i.site, badge(i.severity, tone[i.severity]), i.what.slice(0, 90), i.stage], open(i))), 'No incidents.')]
  } },
  report: { label: 'Daily report', async render(state) {
    const sites = await api('/sites')
    reportSite ||= sites[0]?.id ?? ''
    if (!reportSite) return [head('Daily report'), h('p', {}, 'No sites yet.')]
    const r = await api(`/report?site=${reportSite}&date=${reportDate}`)
    const pick = select('site', sites.map((s) => [s.id, s.name]), reportSite)
    pick.addEventListener('change', (e) => { reportSite = e.target.value; state.show() })
    return [head('Daily report', pick, input('date', { type: 'date', value: reportDate, onchange: (e) => { reportDate = e.target.value; state.show() } }), h('button', { onclick: () => print() }, 'Print')), h('h2', {}, `${r.site} · ${r.client}`), table(['Guard', 'Start', 'End', 'Rounds', 'Missed', 'Handover'], r.shifts.map((s) => tr([s.guard, clock(s.started), s.ended ? clock(s.ended) : 'on duty', s.rounds, s.missed, s.handover])), 'No shifts.'), table(['Time', 'Severity', 'Incident', 'Stage'], r.incidents.map((i) => tr([clock(i.at), badge(i.severity, tone[i.severity]), i.what, i.stage])), 'Nothing to report.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true })), field('Email for high severity alerts', input('alertEmail', { type: 'email', value: state.data.alertEmail ?? '' }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function client(token) {
  const r = await api(`/public/client/${token}?date=${reportDate}`)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, r.company), h('h1', {}, r.site), input('date', { type: 'date', value: r.date, onchange: guard(async (e) => { reportDate = e.target.value; await client(token) }) }), h('div', { class: 'row' }, h('div', { class: 'card' }, h('b', {}, r.rounds), ' rounds'), h('div', { class: 'card' }, h('b', {}, r.missed), ' missed'), h('div', { class: 'card' }, h('b', {}, r.incidents.length), ' incidents')), table(['Time', 'Severity', 'What', 'Stage'], r.incidents.map((i) => tr([clock(i.at), badge(i.severity, tone[i.severity]), i.what, i.stage])), 'Nothing to report.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Guardpost', nav: 'side', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('client') ? client(q.get('client')) : app.show()))()
