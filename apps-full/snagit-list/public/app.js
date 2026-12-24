import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const root = $('#root')
const tone = { spotted: 'bad', assigned: 'warn', fixed: '', closed: 'good' }
const tape = () => h('div', { class: 'tape' }, h('span', {}, 'SNAG WALK · SNAG WALK · SNAG WALK · SNAG WALK · SNAG WALK · SNAG WALK · '))
const head = (s) => h('div', { class: 'row between' }, h('strong', {}, `#${s.ref} ${s.room}`), badge(s.late ? 'late' : s.stage ?? 'assigned', s.late ? 'bad' : tone[s.stage ?? 'assigned']))

async function tradePage(token, given) {
  const d = given ?? await api('/public/trade/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.company} · ${d.name}`)), h('main', { class: 'stack' }, tape(), d.snags.map((s) => sheet('', head(s), h('p', {}, s.what), h('p', { class: 'muted' }, `${s.site_name} · by ${s.due}${s.urgent ? ' · urgent' : ''}`), s.note && h('p', { class: 'error' }, s.note), form([field('Note', input('note', { placeholder: 'What you did' }))], 'Mark fixed', async (v) => tradePage(token, await api(`/public/trade/${token}/fixed`, 'POST', { snag: s.id, note: v.note }))))), !d.snags.length && sheet('', h('p', {}, 'Nothing waiting on you.')))))
}

const tabs = {
  log: { label: 'Log', icon: '⚠', async render(state) {
    const d = await api('/walk')
    if (!d.sites.length) return [tape(), sheet('', h('p', {}, 'Add a site on the Setup tab first.'))]
    return [tape(), sheet('Log a fault', form([field('Site', select('site', d.sites.map((s) => [s.id, s.name]), state.site ?? d.sites[0].id)), field('Room', input('room', { required: true, value: state.room ?? '' })), field('What is wrong', input('what', { required: true })), h('label', { class: 'row' }, input('urgent', { type: 'checkbox' }), 'Urgent')], 'Log it', async (v) => { state.site = v.site; state.room = v.room; await send('/snags', 'POST', { ...v, urgent: !!v.urgent }); await state.show() }))]
  } },
  list: { label: 'List', icon: '📋', async render(state) {
    const d = await api('/walk')
    const post = (s, what, body) => guard(async () => { await send(`/snags/${s.id}/${what}`, 'POST', body); await state.show() })
    const assign = (s) => () => { const x = dialog(`Snag ${s.ref}`, d.trades.length ? form([field('Trade', select('trade', d.trades.map((t) => [t.id, t.name]), s.trade ?? d.trades[0].id)), field('By', input('due', { type: 'date', value: s.due ?? '' }))], 'Assign', async (v) => { x.close(); await post(s, 'assign', v)() }) : h('p', {}, 'Add a trade on the Setup tab.')) }
    const back = (s) => () => { const x = dialog('Send back', form([field('Why', input('why', { required: true }))], 'Send back', async (v) => { x.close(); await post(s, 'check', { pass: false, why: v.why })() })) }
    const closed = d.snags.filter((s) => s.stage === 'closed').length
    return [ring(closed, d.snags.length, 'closed'), ...d.snags.map((s) => sheet('', head(s), h('p', {}, (s.urgent ? '‼ ' : '') + s.what), h('p', { class: 'muted' }, [s.site_name, s.trade_name, s.due && `by ${s.due}`, s.note].filter(Boolean).join(' · ')), h('div', { class: 'row' }, s.stage !== 'closed' && h('button', { onclick: assign(s) }, s.trade ? 'Reassign' : 'Assign'), s.stage === 'assigned' && h('button', { onclick: post(s, 'fixed', {}) }, 'Fixed'), s.stage === 'fixed' && h('button', { class: 'primary', onclick: post(s, 'check', { pass: true }) }, 'Checked OK'), s.stage === 'fixed' && h('button', { onclick: back(s) }, 'Send back'), state.me.role === 'owner' && h('button', { class: 'ghost', 'aria-label': 'Delete snag', onclick: guard(async () => { if (confirm(`Delete snag ${s.ref}?`)) { await api(`/snags/${s.id}`, 'DELETE'); await state.show() } }) }, '✕')))), !d.snags.length && sheet('', h('p', {}, 'No faults logged.'))]
  } },
  setup: { label: 'Setup', icon: '🛠', async render(state) {
    const d = await api('/walk')
    return [...d.sites.map((s) => sheet(s.name, h('button', { onclick: guard(async () => downloadCsv(`${s.name}-handover.csv`, (await api(`/export/${s.id}`)).rows)) }, 'Handover report'))), sheet('Add a site', form([field('Site name', input('name', { required: true }))], 'Add site', async (v) => { await api('/sites', 'POST', v); await state.show() })), sheet('Trades', d.trades.map((t) => h('p', {}, h('a', { href: `/?trade=${t.token}`, target: '_blank' }, `${t.name}’s list`))), form([field('Trade or company', input('name', { required: true })), field('Email', input('contact', { type: 'email' }))], 'Add trade', async (v) => { await api('/trades', 'POST', v); await state.show() }))]
  } },
}

const token = new URLSearchParams(location.search).get('trade')
if (token) guard(() => tradePage(token))()
else phone({ root, appName: 'Snagit List', tabs }).show()
