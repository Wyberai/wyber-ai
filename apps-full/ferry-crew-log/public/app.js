import { $, h, api, field, input, form } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const harbour = () => h('div', { class: 'harbour' }, h('span', {}, '⛴️'), h('i'), h('i'))
const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const tone = { due: 'warn', attention: 'bad', passed: 'good' }

const tabs = {
  deck: { label: 'Deck', icon: '⚓', async render(state) {
    const d = await api('/deck')
    const own = state.me.role === 'owner'
    const result = (i, okay) => () => { const note = okay ? '' : prompt(`${i.label}: what is wrong?`); if (note === null) return; guard(async () => { await send(`/items/${i.id}/result`, 'POST', { ok: okay, note }); await state.show() })() }
    return [harbour(), ...d.vessels.map((v) => sheet('', h('div', { class: 'row between' }, h('h2', {}, v.name), badge(v.ready ? 'ready to sail' : 'not ready', v.ready ? 'good' : 'bad')), v.items.map((i) => h('div', { class: 'check' }, h('div', { class: 'row between' }, h('span', {}, `${i.label}${i.critical ? ' ★' : ''}`), badge(i.stage, tone[i.stage])), h('small', { class: 'muted' }, i.last ? `${i.last.who}, ${when(i.last.at)}${i.last.note ? ` · ${i.last.note}` : ''}` : `every ${i.hours} h`), h('div', { class: 'row' }, h('button', { 'aria-label': `${i.label} passed`, onclick: result(i, true) }, '✓ Pass'), h('button', { class: 'ghost', 'aria-label': `${i.label} defect`, onclick: result(i, false) }, '✗ Defect')))), own && h('button', { class: 'primary', disabled: !v.ready, onclick: () => { const to = prompt('Bound for?'); if (!to) return; const aboard = prompt('Persons aboard, crew included?'); if (aboard) guard(async () => { await api(`/vessels/${v.id}/sail`, 'POST', { to, aboard }); await state.show() })() } }, 'Log the sailing'))), !d.vessels.length && sheet('', h('p', {}, 'Add a vessel on the Setup tab.'))]
  } },
  log: { label: 'Log', icon: '📓', async render() {
    const d = await api('/deck')
    return [sheet('Sailings', d.sailings.map((s) => h('p', {}, `${when(s.at)} · ${s.vessel_name} to ${s.to_} · ${s.aboard} aboard · ${s.master}${s.carried ? ` · carried: ${s.carried}` : ''}`)), !d.sailings.length && h('p', {}, 'None yet.')), sheet('Checks', d.history.map((r) => h('p', { class: r.ok ? '' : 'error' }, `${when(r.at)} · ${r.vessel_name} · ${r.label} · ${r.ok ? 'pass' : r.note} · ${r.who}`))), h('button', { onclick: guard(async () => downloadCsv('deck-log.csv', (await api('/export')).rows)) }, 'Download the log')]
  } },
  setup: { label: 'Setup', icon: '🛠', async render(state) {
    const d = await api('/deck')
    if (state.me.role !== 'owner') return [sheet('', h('p', {}, 'The master sets up vessels and checks.'))]
    return [sheet('Add a vessel', form([field('Name', input('name', { required: true }))], 'Add with starter checks', async (v) => { await api('/vessels', 'POST', v); await state.show() })), ...d.vessels.map((v) => sheet(v.name, v.items.map((i) => h('div', { class: 'row between' }, h('span', {}, `${i.label} · ${i.hours} h${i.critical ? ' · safety' : ''}`), h('button', { class: 'ghost', 'aria-label': `Remove ${i.label}`, onclick: guard(async () => { if (confirm(`Remove ${i.label} and its history?`)) { await api(`/items/${i.id}`, 'DELETE'); await state.show() } }) }, '✕'))), form([field('New check', input('label', { required: true })), field('Every (hours)', input('hours', { type: 'number', value: 12 })), h('label', { class: 'row' }, input('critical', { type: 'checkbox' }), 'Safety item: blocks sailing')], 'Add check', async (x) => { await api(`/vessels/${v.id}/items`, 'POST', { ...x, critical: !!x.critical }); await state.show() }))), sheet('', h('p', { class: 'muted' }, 'A working log. It does not replace the statutory official log or your safety management system.'))]
  } },
}

phone({ root: $('#root'), appName: 'Ferry Crew Log', tabs }).show()
