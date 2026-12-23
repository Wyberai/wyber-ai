import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
let search = ''
const tone = { urgent: 'bad', important: 'warn', 'for information': '' }

const card = (n, state) => {
  const post = async (what, body = {}) => { await api(`/notes/${n.id}/${what}`, 'POST', body); await state.show() }
  return h('article', { class: `note ${n.priority.split(' ')[0]}${n.seen ? '' : ' unseen'}` }, h('div', { class: 'row' }, badge(n.priority, tone[n.priority]), h('b', {}, n.title), h('small', {}, `${n.area} · ${n.who} · ${when(n.at)}`), n.stage === 'acting' && badge('with ' + n.owner, 'good'), n.stage === 'closed' && badge('closed', 'good')), h('p', {}, n.body), n.comments.map((c) => h('p', { class: 'reply' }, h('b', {}, c.who + ': '), c.body)), h('small', {}, n.acks.length ? 'Read by ' + n.acks.map((a) => a.who).join(', ') : 'Nobody has acknowledged this'), n.outcome && h('p', {}, n.outcome),
    n.stage !== 'closed' && h('div', { class: 'row' }, !n.seen && h('button', { class: 'primary', onclick: guard(() => post('ack')) }, 'I have read this'), n.stage !== 'acting' && h('button', { onclick: guard(() => post('take')) }, 'I will deal with it'), h('button', { onclick: guard(async () => { const body = prompt('Add to this note'); if (body) await post('comment', { body }) }) }, 'Add'), h('button', { onclick: guard(async () => { const outcome = prompt('What was done?'); if (outcome) await post('close', { outcome }) }) }, 'Close')))
}

const screens = {
  shift: { label: 'This shift', async render(state) {
    const d = await api('/shift')
    const add = () => { const x = dialog('New note', form([h('div', { class: 'row' }, field('Area', select('area', d.areas.map((a) => [a, a]), d.areas[0])), field('Priority', select('priority', d.priorities.map((p) => [p, p]), 'important'))), field('Title', input('title', { required: true })), field('Details', h('textarea', { name: 'body', rows: 4, required: true }))], 'Add note', async (v) => { await api('/notes', 'POST', v); x.close(); await state.show() })) }
    const give = () => { const x = dialog('Hand over', form([field('What the next shift most needs to know', h('textarea', { name: 'summary', rows: 5, required: true }))], `Hand over ${d.notes.length} open item(s)`, async (v) => { await api('/handovers', 'POST', v); x.close(); await state.show() })) }
    const pending = d.handovers.find((x) => !x.incoming)
    return [head('This shift', h('button', { onclick: add, class: 'primary' }, 'New note'), h('button', { onclick: give }, 'Hand over')), pending && h('div', { class: 'card handover' }, h('b', {}, `Handover from ${pending.outgoing}, ${when(pending.at)}`), h('p', {}, pending.summary), h('small', {}, pending.carried.map((c) => c.title).join(' · ')), pending.outgoing !== d.me && h('button', { class: 'primary', onclick: guard(async () => { await api(`/handovers/${pending.id}/accept`, 'POST', {}); toast('Handover accepted'); await state.show() }) }, 'Accept handover')), d.unread > 0 && h('p', {}, badge(`${d.unread} to read`, 'warn')), h('div', { class: 'stack' }, d.notes.map((n) => card(n, state)), !d.notes.length && h('p', { class: 'muted' }, 'Nothing open. Quiet night.'))]
  } },
  history: { label: 'History', async render(state) {
    const list = await api('/history?q=' + encodeURIComponent(search))
    const d = await api('/shift')
    return [head('History', input('q', { value: search, placeholder: 'Search notes', 'aria-label': 'Search', onchange: guard(async (e) => { search = e.target.value; await state.show() }) })), list.map((n) => card(n, state)), h('h2', {}, 'Handovers'), table(['When', 'From', 'To', 'Summary'], d.handovers.map((x) => tr([when(x.at), x.outgoing, x.incoming ?? badge('waiting', 'warn'), x.summary])), 'None yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Site'), form([field('Name', input('site', { value: state.data.site, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add an area'), form([field('Area', input('name', { required: true }))], 'Add', async (v) => { await api('/areas', 'POST', v); toast('Added') })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Nightshift Handover', screens, load: async () => { const s = await api('/settings'); return { title: s.site, ...s } } })
guard(() => app.show())()
