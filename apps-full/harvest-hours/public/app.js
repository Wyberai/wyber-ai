import { $, h, api, dialog, field, input, form, swap } from '/kit.js'
import { guard, badge, money, toCents, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const tone = { picking: 'warn', tipped: '', weighed: 'good' }
const vines = () => h('div', { class: 'vines' }, Array.from({ length: 7 }, (_, i) => h('i', { style: `--i:${i}` }, '🍇')))
const since = (t) => { const m = Math.round((Date.now() - t) / 60000); return `${Math.floor(Math.max(0, m) / 60)}h ${Math.max(0, m) % 60}m` }
const kg = (g) => `${(g / 1000).toFixed(1)} kg`
const rowForm = (label, submit) => form([h('div', { class: 'row' }, field('Block', input('block', { required: true })), field('Row', input('row', { type: 'number', min: 1, required: true })))], label, submit)

async function pickerPage(token, given) {
  const d = given ?? await api('/public/picker/' + token)
  const post = (body) => guard(async () => pickerPage(token, await api('/public/picker/' + token, 'POST', body)))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.farm} · ${d.name}`)), h('main', { class: 'stack' }, vines(),
    !d.on ? h('button', { class: 'primary big', onclick: post({ what: 'on' }) }, 'Clock on') : h('div', { class: 'stack' }, h('p', {}, `On for ${since(d.on)}`), d.picking ? sheet(`Block ${d.picking.block}, row ${d.picking.row}`, h('button', { class: 'primary big', onclick: post({ what: 'tip', row: d.picking.id }) }, 'Tipped')) : sheet('Start a row', rowForm('Start picking', (v) => post({ what: 'row', ...v })())), !d.picking && h('button', { onclick: () => post({ what: 'off', rest: prompt('Break minutes', '30') ?? 0 })() }, 'Clock off')),
    d.week && sheet('This week', h('p', {}, `${(d.week.minutes / 60).toFixed(1)} hours · ${kg(d.week.grams)}`), h('p', { class: 'huge' }, money(d.week.pay, d.currency))),
    d.rows.map((r) => h('div', { class: 'card row between' }, h('span', {}, `${r.block} row ${r.row}`), badge(r.grams ? kg(r.grams) : r.state, tone[r.state]))))))
}

const tabs = {
  field: { label: 'Field', icon: '🌾', async render(state) {
    const d = await api('/farm')
    const post = (path, body = {}) => guard(async () => { await send(path, 'POST', body); await state.show() })
    const start = (p) => () => { const x = dialog(`Row for ${p.name}`, rowForm('Start', async (v) => { x.close(); await post(`/pickers/${p.id}/row`, v)() })) }
    return [vines(), ...d.pickers.map((p) => sheet('', h('div', { class: 'row between' }, h('strong', {}, p.name), badge(p.on ? (p.picking ? `${p.picking.block} row ${p.picking.row}` : `on ${since(p.on)}`) : 'off', p.on ? 'warn' : '')), h('div', { class: 'row' }, !p.on && h('button', { onclick: post(`/pickers/${p.id}/on`) }, 'Clock on'), p.on && !p.picking && h('button', { class: 'primary', onclick: start(p) }, 'Start row'), p.picking && h('button', { class: 'primary', onclick: post(`/rows_/${p.picking.id}/tip`) }, 'Tipped'), p.on && !p.picking && h('button', { onclick: () => post(`/pickers/${p.id}/off`, { rest: prompt('Break minutes', '30') ?? 0 })() }, 'Clock off'), h('a', { href: `/?picker=${p.token}`, target: '_blank' }, 'Their page')))), sheet('Add a picker', form([field('Name', input('name', { required: true }))], 'Add', async (v) => { await api('/pickers', 'POST', v); await state.show() }))]
  } },
  scale: { label: 'Scale', icon: '⚖', async render(state) {
    const d = await api('/farm')
    const waiting = d.rows.filter((r) => r.state === 'tipped')
    const weigh = (r, v) => guard(async () => { await send(`/rows_/${r.id}/weigh`, 'POST', { grams: Math.round(Number(v) * 1000) }); await state.show() })
    return [sheet('', h('p', {}, waiting.length ? `${waiting.length} rows waiting for the scale` : 'Nothing waiting.')), ...waiting.map((r) => sheet(`${r.picker_name} · ${r.block} row ${r.row}`, form([field('Kilos', input('kilos', { type: 'number', step: '0.1', min: 0.1, required: true, inputmode: 'decimal' }))], 'Weighed', (v) => weigh(r, v.kilos)()))), ...d.rows.filter((r) => r.state === 'weighed').map((r) => h('div', { class: 'card row between' }, h('span', {}, `${r.picker_name} · ${r.block} row ${r.row} · ${kg(r.grams)}`), h('button', { class: 'ghost', onclick: () => { const v = prompt('Correct weight in kilos', (r.grams / 1000).toFixed(1)); if (v) weigh(r, v)() } }, 'Correct')))]
  } },
  pay: { label: 'Pay', icon: '💷', async render(state) {
    const d = await api('/farm')
    return [h('h2', {}, `Week of ${d.week}`), ...d.sheet.map((r) => sheet('', h('div', { class: 'row between' }, h('strong', {}, r.name), h('strong', {}, money(r.pay, d.currency))), h('p', { class: 'muted' }, `${(r.minutes / 60).toFixed(1)} h · ${r.rows} rows · ${kg(r.grams)}${r.topUp ? ` · includes ${money(r.topUp, d.currency)} top-up` : ''}`))), state.me.role === 'owner' && sheet('Rates', form([field('Per kilo', input('rate', { type: 'number', step: '0.01', value: (d.rate / 100).toFixed(2) })), field('Hourly minimum', input('minimum', { type: 'number', step: '0.01', value: (d.minimum / 100).toFixed(2) }))], 'Save rates', async (v) => { await api('/rates', 'POST', { rate: toCents(v.rate), minimum: toCents(v.minimum) }); await state.show() }), h('button', { onclick: guard(async () => downloadCsv(`pay-${d.week}.csv`, (await api('/export/' + d.week)).rows)) }, 'Download pay sheet'))]
  } },
}

const token = new URLSearchParams(location.search).get('picker')
if (token) guard(() => pickerPage(token))()
else phone({ root, appName: 'Harvest Hours', tabs }).show()
