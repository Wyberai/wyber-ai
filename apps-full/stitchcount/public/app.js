import { $, h, api, dialog, field, input, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { planned: '', 'on hooks': 'warn', finished: 'good' }
const yarn = () => h('div', { class: 'yarn' }, h('div', { class: 'ball' }), h('i'))
const hours = (s) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`

const tabs = {
  count: { label: 'Count', icon: '🧶', async render(state) {
    const d = await api('/basket')
    const open = d.projects.filter((p) => p.state !== 'finished')
    const p = open.find((x) => x.id === state.pick) ?? open[0]
    if (!p) return [yarn(), sheet('', h('p', {}, 'Cast on something on the Projects tab.'))]
    const tap = (by) => guard(async () => { await send(`/projects/${p.id}/count`, 'POST', { by }); await state.show() })
    return [yarn(), open.length > 1 && h('div', { class: 'row' }, open.map((x) => h('button', { class: x.id === p.id ? 'primary' : '', onclick: () => { state.pick = x.id; state.show() } }, x.name))), h('h2', {}, p.name), p.now.length > 0 && h('div', { class: 'pinned' }, h('small', {}, `Row ${p.next}`), p.now.map((w) => h('p', {}, w))), h('button', { class: 'counter', 'aria-label': 'Finished a row', onclick: tap(1) }, h('span', {}, String(p.row)), h('small', {}, p.rows ? `of ${p.rows} rows` : 'rows done')), p.inRepeat && h('p', { class: 'muted centre' }, `Repeat ${p.repeats + 1}, row ${p.inRepeat} of ${p.repeat}`), p.percent !== null && h('div', { class: 'bar' }, h('i', { style: `width:${p.percent}%` })), h('div', { class: 'row' }, h('button', { onclick: tap(-1) }, 'Unpick one'), h('button', { onclick: () => { const x = dialog('Pin a note', form([field('Row', input('row', { type: 'number', min: 1, value: p.next })), field('And every … rows (optional)', input('every', { type: 'number', min: 1 })), field('Note', input('words', { required: true, placeholder: 'Cable left' }))], 'Pin it', async (v) => { await api(`/projects/${p.id}/note`, 'POST', v); x.close(); await state.show() })) } }, 'Pin a note'), p.state === 'on hooks' && h('button', { onclick: guard(async () => { if (confirm(`Cast off ${p.name}?`)) { await api(`/projects/${p.id}/finish`, 'POST', {}); await state.show('projects') } }) }, 'Cast off')), ...p.notes.map((n) => h('div', { class: 'card row between' }, h('span', {}, `Row ${n.row}${n.every ? ` then every ${n.every}` : ''}: ${n.words}`), h('button', { class: 'ghost', 'aria-label': 'Remove note', onclick: guard(async () => { await api(`/notes_/${n.id}`, 'DELETE'); await state.show() }) }, '✕')))]
  } },
  projects: { label: 'Projects', icon: '🧺', async render(state) {
    const d = await api('/basket')
    return [sheet('New project', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Yarn', input('yarn')), field('Needle or hook', input('needle'))), h('div', { class: 'row' }, field('Total rows', input('rows', { type: 'number', min: 1 })), field('Rows in a repeat', input('repeat', { type: 'number', min: 2 })))], 'Add', async (v) => { await api('/projects', 'POST', v); await state.show() })), ...d.projects.map((p) => sheet('', h('div', { class: 'row between' }, h('strong', {}, p.name), badge(p.stage, tone[p.stage])), h('p', { class: 'muted' }, [p.yarn, p.needle, `${p.row} rows`, p.seconds > 0 && hours(p.seconds), p.finished && `finished ${p.finished}`].filter(Boolean).join(' · ')), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Delete ${p.name}?`)) { await api(`/projects/${p.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))]
  } },
}

phone({ root: $('#root'), appName: 'Stitchcount', tabs }).show()
