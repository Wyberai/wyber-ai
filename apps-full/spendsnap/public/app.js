import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, badge, money, toCents, downloadCsv } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { new: 'warn', sorted: '', reviewed: 'good' }

const tabs = {
  snap: { label: 'Snap', icon: '⚡', async render(state) {
    const d = await api('/month')
    const f = form([h('input', { name: 'amount', class: 'amount', type: 'number', step: '0.01', min: '0.01', placeholder: '0.00', required: true, 'aria-label': 'Amount' }), field('What was it?', input('what', { required: true })), h('div', { class: 'chips' }, d.categories.map((c) => h('label', {}, input('category', { type: 'radio', value: c.category }), h('span', {}, c.category)))), h('label', { class: 'row' }, input('repeat', { type: 'checkbox' }), 'Every month')], 'Snap it', async (v) => { await send('/spends', 'POST', { what: v.what, cents: toCents(v.amount), category: v.category, repeat: !!v.repeat }); await state.show() })
    return [h('div', { class: 'coin' }, h('span', {}, '🪙')), h('p', { class: 'mid' }, `${money(d.total, d.currency)} this month`), sheet('', f)]
  } },
  sort: { label: 'Sort', icon: '🗂', async render(state) {
    const d = await api('/month')
    const post = (path, body, method = 'POST') => guard(async () => { await send(path, method, body); await state.show() })
    return [h('h2', {}, d.unsorted ? `${d.unsorted} to sort` : 'All sorted'), ...d.spends.map((s) => { const pick = select('category', [['', 'Choose…'], ...d.categories.map((c) => [c.category, c.category])], s.category); pick.addEventListener('change', () => post(`/spends/${s.id}`, { category: pick.value })()); return sheet('', h('div', { class: 'row between' }, h('strong', {}, s.what), h('strong', {}, money(s.cents, d.currency))), h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${s.date}${s.repeat ? ' · monthly' : ''}`), badge(s.stage, tone[s.stage])), pick, h('div', { class: 'row' }, s.stage === 'sorted' && h('button', { class: 'primary', onclick: post(`/spends/${s.id}`, { reviewed: true }) }, 'Looks right'), h('button', { class: 'ghost', onclick: post(`/spends/${s.id}`, {}, 'DELETE') }, 'Delete'))) }), !d.spends.length && sheet('', h('p', {}, 'Nothing snapped this month.'))]
  } },
  budget: { label: 'Budget', icon: '🎯', async render(state) {
    const d = await api('/month')
    return [ring(Math.round(d.total / 100), Math.round(d.budget / 100), 'of budget'), ...d.categories.map((c) => sheet('', h('div', { class: 'row between' }, h('h2', {}, c.category), h('span', { class: c.left < 0 ? 'error' : 'muted' }, c.left < 0 ? `${money(-c.left, d.currency)} over` : `${money(c.left, d.currency)} left`)), h('div', { class: 'bar' }, h('i', { style: `--w:${c.budget ? Math.min(100, (c.spent / c.budget) * 100) : 0}%` })))), sheet('Set a budget', form([field('Category', input('category', { required: true })), field('A month', input('amount', { type: 'number', step: '1', required: true }))], 'Save budget', async (v) => { await api('/budgets', 'POST', { category: v.category, cents: toCents(v.amount) }); await state.show() })), h('button', { onclick: guard(async () => downloadCsv('spending.csv', (await api('/export')).rows)) }, 'Download spreadsheet'), state.me.role === 'owner' && sheet('Currency', form([field('Code', input('currency', { value: d.currency, maxlength: 3 }))], 'Save currency', async (v) => { await api('/settings', 'PATCH', v); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Spendsnap', tabs }).show()
