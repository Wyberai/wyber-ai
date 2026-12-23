import { $, h, api, field, input, form } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, sheet } from '/phone.js'

const sea = () => h('div', { class: 'deep' }, Array.from({ length: 8 }, (_, i) => h('i', { style: `--i:${i}; left:${8 + i * 11.5}%` })), h('span', {}, '🤿'))
const tone = { unchecked: 'warn', fix: 'bad', passed: 'good' }

function card(c, d, state) {
  const post = (path, body) => guard(async () => { await api(`/checks/${c.id}/${path}`, 'POST', body); await state.show() })
  const buddy = c.date === d.today && c.diver !== d.me
  return sheet('', h('div', { class: 'row between' }, h('strong', {}, `${c.diverName} · ${c.site}`), badge(c.state, tone[c.state])), h('p', { class: 'muted' }, `${c.date} · ${c.mix}% O₂${c.bar ? ` · ${c.bar} bar` : ''}${c.buddyName ? ` · buddy ${c.buddyName}` : ''}`), c.overdue.length > 0 && c.date === d.today && h('p', { class: 'error' }, `Service overdue: ${c.overdue.join(', ')}`), c.points.map((p) => h('div', { class: 'row between point' }, h('span', {}, `${p.ok === 1 ? '✓' : p.ok === 0 ? '✗' : '○'} ${p.label}`, p.note && h('small', { class: 'error' }, ` ${p.note}`)), buddy && h('span', { class: 'row' }, h('button', { 'aria-label': `${p.label} good`, onclick: post('mark', { n: p.n, ok: true }) }, '✓'), h('button', { 'aria-label': `${p.label} problem`, onclick: () => { const note = prompt('What is wrong?'); if (note) post('mark', { n: p.n, ok: false, note })() } }, '✗')))), buddy && c.state !== 'passed' && h('button', { class: 'primary', onclick: () => { const bar = prompt('Cylinder pressure, bar?', '220'); if (bar) post('pass', { bar })() } }, 'Pass the check'), c.date === d.today && c.diver === d.me && c.state !== 'passed' && h('p', { class: 'muted' }, 'Hand the phone to your buddy, or have them open this on theirs.'))
}

const tabs = {
  check: { label: 'Checks', icon: '✅', async render(state) {
    const d = await api('/dive')
    return [sea(), sheet('Start my check', form([field('Dive site', input('site', { required: true })), field('Oxygen %', input('mix', { type: 'number', value: 21, min: 21, max: 100 }))], 'Ready for my buddy', async (v) => { await api('/checks', 'POST', v); await state.show() })), ...d.checks.map((c) => card(c, d, state))]
  } },
  gear: { label: 'Kit', icon: '🧰', async render(state) {
    const d = await api('/dive')
    const post = (path, method = 'POST') => guard(async () => { await api(path, method, method === 'POST' ? {} : undefined); await state.show() })
    return [...d.gear.map((g) => sheet('', h('div', { class: 'row between' }, h('strong', {}, g.name), g.months ? badge(g.overdue ? 'overdue' : g.soon ? 'due soon' : 'in date', g.overdue ? 'bad' : g.soon ? 'warn' : 'good') : null), h('p', { class: 'muted' }, g.months ? `every ${g.months} months${g.due ? ` · next ${g.due}` : ' · no service date'}` : 'no servicing needed'), h('div', { class: 'row' }, g.months > 0 && h('button', { onclick: post(`/gear/${g.id}/serviced`) }, 'Serviced today'), h('button', { class: 'ghost', onclick: post(`/gear/${g.id}`, 'DELETE') }, 'Remove')))), sheet('Add kit', form([field('Item', input('name', { required: true, placeholder: 'Regulator' })), h('div', { class: 'row' }, field('Last serviced', input('serviced', { type: 'date', max: d.today })), field('Every (months)', input('months', { type: 'number', min: 1 })))], 'Add', async (v) => { await api('/gear', 'POST', v); await state.show() })), h('button', { onclick: guard(async () => downloadCsv('buddy-checks.csv', (await api('/export')).rows)) }, 'Download the record')]
  } },
}

phone({ root: $('#root'), appName: 'Kitcheck Dive', tabs }).show()
