import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge, money, toCents } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const root = $('#root')
const coins = () => h('div', { class: 'run' }, h('span', {}, '🏃'), h('i'), h('i'), h('i'))

async function kidPage(token, given) {
  const d = given ?? await api('/public/kid/' + token)
  const post = (body) => guard(async () => kidPage(token, await api('/public/kid/' + token, 'POST', body)))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.home} · ${d.name}`)), h('main', { class: 'stack' }, coins(), h('p', { class: 'huge' }, money(d.balance, d.currency)), d.goalAmount > 0 && ring(Math.min(d.balance, d.goalAmount), d.goalAmount, `towards ${d.goal}`), ...d.jobs.map((j) => sheet('', h('div', { class: 'row between' }, h('strong', {}, j.what), h('span', { class: 'pays' }, money(j.pays, d.currency))), j.why && h('p', { class: 'error' }, j.why), j.state === 'open' ? h('button', { class: 'primary', onclick: post({ what: 'claim', job: j.id }) }, 'Mine') : j.done ? h('p', { class: 'muted' }, 'Waiting for a grown-up to check') : h('button', { class: 'primary', onclick: post({ what: 'done', job: j.id }) }, 'Done it'))), !d.jobs.length && sheet('', h('p', {}, 'No jobs on the board.')), sheet('Saving for', form([field('What', input('goal', { value: d.goal })), field('How much', input('amount', { type: 'number', step: '0.01', value: d.goalAmount ? (d.goalAmount / 100).toFixed(2) : '' }))], 'Set goal', async (v) => kidPage(token, await api('/public/kid/' + token, 'POST', { what: 'goal', goal: v.goal, amount: toCents(v.amount || 0) })))), d.history.length > 0 && sheet('Money', d.history.map((l) => h('p', {}, `${l.date} · ${l.what} · ${money(l.amount, d.currency)}`))), h('button', { class: 'ghost', onclick: guard(() => kidPage(token)) }, 'Refresh'))))
}

const tabs = {
  jobs: { label: 'Jobs', icon: '🧹', async render(state) {
    const d = await api('/house')
    const check = (j, body) => guard(async () => { await send(`/jobs/${j.id}/approve`, 'POST', body); await state.show() })
    const waiting = d.jobs.filter((j) => j.stage === 'claimed' && j.done)
    const rest = d.jobs.filter((j) => !waiting.includes(j))
    return [coins(), waiting.length > 0 && h('h2', {}, 'To check'), ...waiting.map((j) => sheet(`${j.kid_name}: ${j.what}`, h('div', { class: 'row' }, h('button', { class: 'primary', onclick: check(j, { ok: true }) }, `Pay ${money(j.pays, d.currency)}`), h('button', { onclick: () => { const why = prompt('What still needs doing?'); if (why) check(j, { ok: false, why })() } }, 'Not yet')))), sheet('New job', form([field('Job', input('what', { required: true })), h('div', { class: 'row' }, field('Pays', input('pays', { type: 'number', step: '0.01', required: true })), field('Repeat every (days)', input('repeat', { type: 'number', min: 1 })))], 'Put it up', async (v) => { await api('/jobs', 'POST', { what: v.what, pays: toCents(v.pays), repeat: v.repeat }); await state.show() })), ...rest.map((j) => h('div', { class: 'card row between' }, h('span', {}, `${j.what} · ${money(j.pays, d.currency)}`), h('span', { class: 'row' }, badge(j.kid_name ? `${j.stage} · ${j.kid_name}` : j.stage, j.stage === 'paid' ? 'good' : j.stage === 'claimed' ? 'warn' : ''), j.stage !== 'paid' && h('button', { class: 'ghost', 'aria-label': `Remove ${j.what}`, onclick: guard(async () => { await api(`/jobs/${j.id}`, 'DELETE'); await state.show() }) }, '✕'))))]
  } },
  kids: { label: 'Kids', icon: '🧒', async render(state) {
    const d = await api('/house')
    const cash = (k, sign) => () => { const amount = prompt(sign < 0 ? `Cash given to ${k.name}` : `Add to ${k.name}`); if (!amount) return; const what = prompt('What for?', sign < 0 ? 'Cashed out' : 'Birthday'); if (what) guard(async () => { await api(`/kids/${k.id}/money`, 'POST', { amount: sign * toCents(amount), what }); await state.show() })() }
    return [...d.kids.map((k) => sheet(k.name, h('p', { class: 'huge' }, money(k.balance, d.currency)), k.goal && h('p', { class: 'muted' }, `Saving for ${k.goal}`), h('div', { class: 'row' }, h('button', { onclick: cash(k, -1) }, 'Cash out'), h('button', { onclick: cash(k, 1) }, 'Add money')), h('a', { href: `/?kid=${k.token}`, target: '_blank' }, `${k.name}’s page`), k.history.slice(0, 4).map((l) => h('p', { class: 'muted' }, `${l.date} · ${l.what} · ${money(l.amount, d.currency)}`)))), sheet('Add a child', form([field('Name', input('name', { required: true }))], 'Add', async (v) => { await api('/kids', 'POST', v); await state.show() })), sheet('', h('p', { class: 'muted' }, 'This keeps count. It does not hold or send real money.'))]
  } },
}

const token = new URLSearchParams(location.search).get('kid')
if (token) guard(() => kidPage(token))()
else phone({ root, appName: 'Allowance Run', tabs }).show()
