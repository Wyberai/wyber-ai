import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge, bars, downloadCsv } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const root = $('#root')
const nf = new Intl.NumberFormat()
const tone = { joined: '', walking: 'warn', synced: 'good' }
const trail = (km, of) => h('div', { class: 'trail', role: 'img', 'aria-label': `${km} of ${of} km` }, h('span', { style: `left:${Math.min(92, (km / of) * 92)}%` }, '🚶'), h('b', {}, '🏁'))
const progress = (d) => sheet(d.route, trail(d.km, d.routeKm), h('p', { class: 'muted' }, `${nf.format(d.km)} of ${d.routeKm} km walked together`))

async function walkerPage(token, given) {
  const d = given ?? await api('/public/walker/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, `${d.challenge} · ${d.name}`)), h('main', { class: 'stack' }, h('p', { class: 'huge' }, nf.format(d.total)), h('p', { class: 'muted' }, `steps for ${d.team} · ${d.streak} day streak`), sheet(d.todaySteps === null ? 'Today’s steps' : `Today: ${nf.format(d.todaySteps)}`, form([field('Steps', input('steps', { type: 'number', min: 0, max: 100000, required: true, inputmode: 'numeric' })), field('Day', input('date', { type: 'date', value: d.today, max: d.today }))], 'Save', async (v) => walkerPage(token, await api('/public/walker/' + token, 'POST', v)))), progress(d), bars('Your week', d.week), bars('Teams, per walker', d.teams.map((t) => ({ name: t.name, value: t.average }))))))
}

const tabs = {
  board: { label: 'Board', icon: '👟', async render() {
    const d = await api('/crew')
    return [progress(d), ring(d.walkers.filter((w) => w.stage === 'synced').length, d.walkers.length, 'in today'), d.teams.length > 0 && bars('Teams, average steps each', d.teams.map((t) => ({ name: `${t.name} (${t.walkers})`, value: t.average }))), ...d.walkers.map((w, i) => h('div', { class: 'card row between' }, h('span', {}, `${i + 1}. ${w.name}`, h('small', { class: 'muted' }, ` ${w.team}`)), h('span', { class: 'row' }, h('strong', {}, nf.format(w.total)), badge(w.stage, tone[w.stage])))), !d.walkers.length && sheet('', h('p', {}, 'Add walkers on the Crew tab.'))]
  } },
  crew: { label: 'Crew', icon: '👥', async render(state) {
    const d = await api('/crew')
    const enter = (w) => guard(async () => { const n = prompt(`Steps today for ${w.name}`, w.today ?? ''); if (n === null || n === '') return; await send(`/walkers/${w.id}/steps`, 'POST', { steps: Number(n) }); await state.show() })
    return [sheet('Walkers', d.walkers.map((w) => h('div', { class: 'row between' }, h('a', { href: `/?walker=${w.token}`, target: '_blank' }, w.name), h('span', { class: 'row' }, h('button', { onclick: enter(w) }, 'Enter steps'), state.me.role === 'owner' && h('button', { class: 'ghost', 'aria-label': `Remove ${w.name}`, onclick: guard(async () => { if (confirm(`Remove ${w.name}?`)) { await api(`/walkers/${w.id}`, 'DELETE'); await state.show() } }) }, '✕')))), form([field('Name', input('name', { required: true })), field('Team', input('team', { required: true }))], 'Add walker', async (v) => { await api('/walkers', 'POST', v); await state.show() })), state.me.role === 'owner' && sheet('Challenge dates', form([field('Starts', input('starts', { type: 'date', value: d.starts })), field('Ends', input('ends', { type: 'date', value: d.ends }))], 'Save dates', async (v) => { await api('/dates', 'POST', v); await state.show() })), h('button', { onclick: guard(async () => downloadCsv('steps.csv', (await api('/export')).rows)) }, 'Download every step')]
  } },
}

const token = new URLSearchParams(location.search).get('walker')
if (token) guard(() => walkerPage(token))()
else phone({ root, appName: 'Stepcrew', tabs }).show()
