import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, badge, stat, money, toCents, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const tone = { resting: '', ready: 'good', opened: 'warn' }
const colours = ['red', 'white', 'rosé', 'sparkling', 'sweet'].map((c) => [c, c])
const glass = () => h('div', { class: 'glass' }, h('i'))
const title = (w) => `${w.name}${w.vintage ? ' ' + w.vintage : ''}`

function uncork(w, state) {
  const x = dialog(`Open ${title(w)}`, form([field('Score, 1 to 10 (optional)', input('score', { type: 'number', min: 1, max: 10 })), field('Tasting note', input('words'))], 'Open it', async (v) => { await send(`/wines/${w.id}/open`, 'POST', v); x.close(); await state.show() }))
}

const tabs = {
  tonight: { label: 'Tonight', icon: '🍷', async render(state) {
    const d = await api('/cellar')
    const { picks } = await api(`/pick?meal=${encodeURIComponent(state.meal ?? '')}`)
    return [glass(), sheet('What is for dinner?', form([field('A word or two', input('meal', { value: state.meal ?? '', placeholder: 'lamb, fish, cheese' }))], 'Suggest', async (v) => { state.meal = v.meal; await state.show() })), ...picks.map((w) => sheet('', h('h2', {}, title(w)), h('p', { class: 'muted' }, `${w.maker} · ${w.colour} · rack ${w.rack || '?'} · drink by ${w.to_}`), w.goes && h('p', {}, `Goes with ${w.goes}`), h('button', { class: 'primary', onclick: () => uncork(w, state) }, 'Open this'))), !picks.length && sheet('', h('p', {}, d.wines.length ? 'Nothing ready matches that.' : 'Add bottles on the Cellar tab.'))]
  } },
  cellar: { label: 'Cellar', icon: '🍾', async render(state) {
    const d = await api('/cellar')
    return [h('div', { class: 'stats' }, stat('Bottles', d.totals.bottles), stat('Ready', d.totals.ready), stat('Paid', money(d.totals.value, d.currency))), ...d.wines.filter((w) => w.count > 0).map((w) => sheet('', h('div', { class: 'row between' }, h('strong', {}, `${w.count} × ${title(w)}`), badge(w.past ? 'past its best' : w.urgent ? 'drink this year' : w.stage, w.urgent ? 'bad' : tone[w.stage])), h('p', { class: 'muted' }, `${w.colour} · rack ${w.rack || '?'} · ${w.from_} to ${w.to_}`), h('div', { class: 'row' }, h('button', { onclick: () => uncork(w, state) }, 'Open one'), h('button', { onclick: guard(async () => { await send(`/wines/${w.id}/more`, 'POST', { count: 1 }); await state.show() }) }, '+1'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Delete ${title(w)}?`)) { await api(`/wines/${w.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))), sheet('Add bottles', form([field('Wine', input('name', { required: true })), field('Maker', input('maker')), h('div', { class: 'row' }, field('Vintage', input('vintage', { type: 'number' })), field('Colour', select('colour', colours, 'red'))), h('div', { class: 'row' }, field('Drink from', input('from', { type: 'number', value: d.year })), field('To', input('to', { type: 'number', value: d.year + 4 }))), h('div', { class: 'row' }, field('How many', input('count', { type: 'number', value: 1, min: 1 })), field('Price each', input('price', { type: 'number', step: '0.01' }))), field('Rack', input('rack')), field('Goes with', input('goes'))], 'Add', async (v) => { await api('/wines', 'POST', { ...v, price: toCents(v.price || 0) }); await state.show() })), h('button', { onclick: guard(async () => downloadCsv('cellar.csv', (await api('/export')).rows)) }, 'Download the cellar list')]
  } },
  notes: { label: 'Notes', icon: '📝', async render() {
    const d = await api('/cellar')
    return d.log.length ? d.log.map((o) => sheet(`${o.name}${o.vintage ? ' ' + o.vintage : ''}`, h('p', { class: 'muted' }, `${o.date} · ${o.who}${o.score ? ` · ${o.score}/10` : ''}`), o.words && h('p', {}, o.words))) : sheet('', h('p', {}, 'Nothing opened yet.'))
  } },
}

phone({ root: $('#root'), appName: 'Winecellar', tabs }).show()
