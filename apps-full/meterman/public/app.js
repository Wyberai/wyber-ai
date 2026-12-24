import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { 'to read': '', 'no access': 'warn', read: 'good' }
const dial = (value, digits) => h('div', { class: 'dial' }, String(value ?? 0).padStart(digits, '0').split('').map((c, i) => h('b', { style: `--i:${i}` }, value === null ? '–' : c)))

const tabs = {
  walk: { label: 'Walk', icon: '🚶', async render(state) {
    const d = await api('/walk')
    if (!d.round) return [dial(null, 5), sheet('', h('p', {}, 'No round is open. Start one on the Rounds tab.'))]
    const read = (m, value, sure) => guard(async () => {
      try { await send(`/meters/${m.id}/read`, 'POST', { value, sure }) }
      catch (e) { if (!sure && e.message.startsWith('Check it') && confirm(`${e.message}. Keep ${value}?`)) await send(`/meters/${m.id}/read`, 'POST', { value, sure: true }); else throw e }
      await state.show()
    })()
    const away = (m) => () => { const x = dialog('No access', form([field('Why', input('note', { required: true, value: 'Nobody in' }))], 'Save', async (v) => { await send(`/meters/${m.id}/noaccess`, 'POST', v); x.close(); await state.show() })) }
    const done = d.meters.filter((m) => m.stage !== 'to read').length
    const sorted = [...d.meters].sort((a, b) => (a.stage !== 'to read') - (b.stage !== 'to read'))
    return [ring(done, d.meters.length, 'meters'), h('p', { class: 'muted' }, d.streets.map((s) => `${s.name} ${s.done}/${s.total}`).join(' · ')), ...sorted.map((m) => sheet('', h('div', { class: 'row between' }, h('h2', {}, `${m.number} ${m.street}`), badge(m.stage, tone[m.stage])), h('p', { class: 'muted' }, [m.serial, m.where_, m.last === null ? '' : `last ${m.last}`].filter(Boolean).join(' · ')), m.stage === 'read' && dial(m.value, m.digits), m.flag && h('p', { class: 'error' }, `Kept though ${m.flag}`), m.note && h('p', {}, m.note), form([field('Reading', input('value', { type: 'number', inputmode: 'numeric', required: true, min: 0 }))], m.stage === 'read' ? 'Correct it' : 'Save', async (v) => read(m, Number(v.value), false)), m.stage === 'to read' && h('button', { class: 'ghost', onclick: away(m) }, 'No access'))), !d.meters.length && sheet('', h('p', {}, 'Add meters on the Meters tab.'))]
  } },
  meters: { label: 'Meters', icon: '🔢', async render(state) {
    const d = await api('/walk')
    return [sheet('Add a meter', form([field('Street', input('street', { required: true, value: state.street ?? '' })), field('House number', input('number', { required: true })), field('Serial', input('serial', { required: true })), field('Where it is', input('where', { placeholder: 'Box by the side door' })), field('Dials', input('digits', { type: 'number', value: 5, min: 4, max: 8 }))], 'Add', async (v) => { state.street = v.street; await api('/meters', 'POST', { ...v, digits: Number(v.digits) }); await state.show() })), sheet(`${d.meters.length} meters`, d.meters.map((m) => h('p', { class: 'muted' }, `${m.number} ${m.street} · ${m.serial}`)))]
  } },
  rounds: { label: 'Rounds', icon: '📋', async render(state) {
    const d = await api('/walk'), owner = state.me.role === 'owner'
    return [owner && !d.round && sheet('Start a round', form([field('Name', input('name', { required: true, placeholder: 'March' }))], 'Start', async (v) => { await api('/rounds', 'POST', v); state.view = 'walk'; await state.show() })), owner && d.round && h('button', { onclick: guard(async () => { if (confirm(`Close ${d.round.name}?`)) { await api('/rounds/close', 'POST', {}); await state.show() } }) }, `Close ${d.round.name}`), ...d.rounds.map((r) => sheet(r.name, h('p', { class: 'muted' }, `${r.opened}${r.closed ? ' to ' + r.closed : ', open'} · ${r.n} entered`), h('button', { onclick: guard(async () => downloadCsv(`${r.name}.csv`, (await api(`/export/${r.id}`)).rows)) }, 'Download spreadsheet'))), !d.rounds.length && sheet('', h('p', { class: 'muted' }, 'Rounds appear here.'))]
  } },
}

phone({ root: $('#root'), appName: 'Meterman', tabs }).show()
