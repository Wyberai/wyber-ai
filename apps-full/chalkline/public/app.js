import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const root = $('#root')
const tone = { expected: '', present: 'good', absent: 'bad' }
const court = () => h('div', { class: 'court' }, h('i'), h('span', {}, '🏀'))

async function familyPage(token, given) {
  const d = given ?? await api('/public/player/' + token)
  const say = async (body) => familyPage(token, await api('/public/player/' + token, 'POST', body))
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.club)), h('main', { class: 'stack' }, court(), h('h1', {}, d.name), h('p', { class: 'muted' }, d.team), d.sessions.map((s) => sheet(`${s.date} ${s.what}`, s.state === 'absent' ? [h('p', {}, `Away: ${s.reason}`), h('button', { onclick: guard(() => say({ session: s.id, away: false })) }, 'We can come after all')] : h('button', { onclick: () => { const x = dialog('Cannot make it', form([field('Why', input('reason', { required: true }))], 'Tell the coach', async (v) => { x.close(); await say({ session: s.id, away: true, reason: v.reason }) })) } }, 'Cannot make it'))), !d.sessions.length && sheet('', h('p', {}, 'Nothing planned yet.')))))
}

const tabs = {
  register: { label: 'Register', icon: '✅', async render(state) {
    const d = await api('/club')
    if (state.session) {
      const s = await api('/register/' + state.session)
      const set = (p, st) => guard(async () => { await send('/register/' + s.id, 'POST', { player: p.id, state: p.state === st ? 'expected' : st }); await state.show() })
      return [h('button', { onclick: guard(async () => { state.session = null; await state.show() }) }, '‹ Sessions'), h('h2', {}, `${s.team_name} · ${s.what} · ${s.date}`), ring(s.players.filter((p) => p.state === 'present').length, s.players.length, 'here'), ...s.players.map((p) => h('div', { class: 'card player ' + p.state }, h('div', { class: 'grow' }, h('strong', {}, p.name), p.medical && h('small', { class: 'error' }, p.medical), p.reason && h('small', {}, p.reason), h('small', { class: 'muted' }, p.contact)), badge(p.state, tone[p.state]), h('button', { 'aria-label': `${p.name} present`, class: p.state === 'present' ? 'primary' : '', onclick: set(p, 'present') }, '✓'), h('button', { 'aria-label': `${p.name} absent`, onclick: set(p, 'absent') }, '✕'))), !s.players.length && sheet('', h('p', {}, 'No players on this team yet.'))]
    }
    return [court(), d.teams.length ? sheet('New session', form([field('Team', select('team', d.teams.map((t) => [t.id, t.name]), d.teams[0].id)), field('Date', input('date', { type: 'date', value: d.today })), field('What', input('what', { value: 'Training' }))], 'Open register', async (v) => { state.session = (await api('/sessions_', 'POST', v)).id; await state.show() })) : sheet('', h('p', {}, 'Add a team on the Squad tab.')), ...d.sessions.map((s) => sheet('', h('div', { class: 'row between' }, h('span', {}, `${s.date} ${s.team_name} ${s.what} · ${s.present} here`), h('button', { onclick: guard(async () => { state.session = s.id; await state.show() }) }, 'Register'))))]
  } },
  squad: { label: 'Squad', icon: '👟', async render(state) {
    const d = await api('/club')
    const flagged = d.players.filter((p) => p.missedRunning >= 3)
    return [flagged.length > 0 && sheet('Worth a call', flagged.map((p) => h('p', { class: 'error' }, `${p.name} has missed ${p.missedRunning} running. ${p.contact}`))), ...d.teams.map((t) => sheet(t.name, d.players.filter((p) => p.team === t.id).map((p) => h('div', { class: 'row between' }, h('a', { href: `/?player=${p.token}`, target: '_blank' }, p.name), h('span', { class: 'row' }, h('span', { class: 'muted' }, p.rate === null ? '–' : p.rate + '%'), h('button', { class: 'ghost', 'aria-label': `Remove ${p.name}`, onclick: guard(async () => { if (confirm(`Remove ${p.name}?`)) { await api(`/players/${p.id}`, 'DELETE'); await state.show() } }) }, '✕')))))), d.teams.length > 0 && sheet('Add a player', form([field('Name', input('name', { required: true })), field('Team', select('team', d.teams.map((t) => [t.id, t.name]), state.team ?? d.teams[0].id)), field('Parent or guardian contact', input('contact')), field('Medical note', input('medical'))], 'Add player', async (v) => { state.team = v.team; await api('/players', 'POST', v); await state.show() })), sheet('Add a team', form([field('Team name', input('name', { required: true }))], 'Add team', async (v) => { await api('/teams', 'POST', v); await state.show() }))]
  } },
}

const token = new URLSearchParams(location.search).get('player')
if (token) guard(() => familyPage(token))()
else phone({ root, appName: 'Chalkline', tabs }).show()
