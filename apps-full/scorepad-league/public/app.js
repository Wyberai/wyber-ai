import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const standings = (rows) => h('ol', { class: 'standings' }, h('li', { class: 'hd' }, h('span', {}, '#'), h('span', {}, 'Team'), ['P', 'W', 'D', 'L', 'GD', 'Pts'].map((c) => h('span', {}, c))), rows.map((t, i) => h('li', { style: `--team:${t.colour};--i:${i}` }, h('span', {}, i + 1), h('span', {}, t.name), h('span', {}, t.played), h('span', {}, t.won), h('span', {}, t.drawn), h('span', {}, t.lost), h('span', {}, t.for - t.against), h('b', {}, t.points))))
const label = (m) => (m.stage === 'league' ? `Round ${m.round}` : m.stage === 'semi' ? 'Semi-final' : 'Final')
const scoreline = (m) => h('div', { class: 'scoreline' }, h('span', {}, m.homeName), h('b', {}, m.hs == null ? 'v' : `${m.hs} : ${m.away_s}`), h('span', {}, m.awayName))

const screens = {
  table: { label: 'Table', async render(state) {
    const d = await api('/league')
    return [head('Table', h('a', { href: '/?league', target: '_blank' }, 'Public page')), d.champion && h('div', { class: 'champion' }, `Champions: ${d.champion}`), d.table.length ? standings(d.table) : h('p', { class: 'muted' }, 'Register teams to start.'), d.discipline.length > 0 && [h('h2', {}, 'Discipline'), table(['Player', 'Team', 'Yellow', 'Red', 'Points'], d.discipline.map((p) => tr([p.player, p.team, p.yellow, p.red, p.points])), '')]]
  } },
  fixtures: { label: 'Fixtures', async render(state) {
    const d = await api('/league')
    const boss = state.me.role === 'owner'
    const result = (m) => () => { const x = dialog(`${m.homeName} v ${m.awayName}`, h('div', { class: 'stack' }, m.disputed && badge('disputed: ' + m.disputed, 'bad'), form([h('div', { class: 'row' }, field(m.homeName, input('home', { type: 'number', min: 0, value: m.hs ?? 0 })), field(m.awayName, input('away', { type: 'number', min: 0, value: m.away_s ?? 0 })))], 'Save final result', async (v) => { await api(`/matches/${m.id}/result`, 'POST', { home: Number(v.home), away: Number(v.away) }); x.close(); await state.show() }), form([h('div', { class: 'row' }, field('Team', select('team', [[m.home, m.homeName], [m.away, m.awayName]], m.home)), field('Player', input('player', { required: true })), field('Card', select('colour', [['yellow', 'Yellow'], ['red', 'Red']], 'yellow')))], 'Record card', async (v) => { await api(`/matches/${m.id}/card`, 'POST', v); toast('Recorded') }), boss && !m.confirmed && form([field('New date', input('date', { type: 'date', value: m.date }))], 'Move match', async (v) => { await api(`/matches/${m.id}/move`, 'POST', v); x.close(); await state.show() }))) }
    const draw = () => { const x = dialog('Draw up fixtures', form([field('First round', input('start', { type: 'date', value: d.today, min: d.today })), field('Days between rounds', input('days', { type: 'number', value: 7 }))], 'Create', async (v) => { await api('/fixtures', 'POST', { start: v.start, days: Number(v.days) }); x.close(); await state.show() })) }
    const playoff = () => { const x = dialog('Play-off', form([field('Date', input('date', { type: 'date', value: d.today, min: d.today }))], 'Set matches', async (v) => { await api('/playoff', 'POST', v); x.close(); await state.show() })) }
    return [head('Fixtures', boss && !d.fixtures.length && h('button', { class: 'primary', onclick: draw }, 'Draw fixtures'), boss && d.fixtures.length > 0 && !d.champion && h('button', { onclick: playoff }, 'Play-off')), d.fixtures.map((m) => h('button', { class: 'fixture', onclick: result(m) }, h('small', {}, `${label(m)} · ${m.date}`), scoreline(m), m.disputed ? badge('disputed', 'bad') : m.hs != null && !m.confirmed ? badge('awaiting confirmation', 'warn') : m.confirmed ? badge('final', 'good') : null)), !d.fixtures.length && h('p', { class: 'muted' }, 'No fixtures yet.')]
  } },
  teams: { label: 'Teams', async render(state) {
    const rows = await api('/teams')
    return [head('Teams'), table(['Team', 'Captain', ''], rows.map((t) => tr([h('span', {}, h('i', { class: 'dot', style: `background:${t.colour}` }), ' ' + t.name), t.captain, h('a', { href: '/?team=' + t.token, target: '_blank' }, 'Captain’s page')])), 'No teams yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Team name', input('name', { required: true })), field('Captain', input('captain', { required: true })), field('Colour', input('colour', { type: 'color', value: '#e0483e' })))], 'Register team', async (v) => { await api('/teams', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'League'), form([field('Name', input('league', { value: state.data.league, required: true })), field('Points for a win', input('win', { type: 'number', value: state.data.win })), field('Points for a draw', input('draw', { type: 'number', value: state.data.draw }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function publicPage() {
  const d = await api('/public/league')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.league), d.champion && h('div', { class: 'champion' }, `Champions: ${d.champion}`), standings(d.table), h('h2', {}, 'Fixtures'), d.fixtures.map((m) => h('div', { class: 'fixture' }, h('small', {}, `${label(m)} · ${m.date}`), scoreline(m)))))
}
async function teamPage(token, given) {
  const d = given ?? await api('/public/team/' + token)
  const act = async (body) => teamPage(token, await api('/public/team/' + token, 'POST', body))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.league), h('h1', {}, d.name), d.matches.map((m) => h('article', { class: 'card stack' }, h('small', {}, `${label(m)} · ${m.date}`), scoreline(m), m.confirmed ? badge('final', 'good') : m.date > d.today ? badge('to play') : !m.reported ? form([h('div', { class: 'row' }, field(m.homeName, input('home', { type: 'number', min: 0, required: true })), field(m.awayName, input('away', { type: 'number', min: 0, required: true })))], 'Report result', (v) => act({ match: m.id, action: 'report', home: Number(v.home), away: Number(v.away) })) : m.reported === d.id ? badge('waiting for the other captain', 'warn') : h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => act({ match: m.id, action: 'confirm' })) }, 'Confirm score'), h('button', { onclick: guard(async () => { const reason = prompt('What is wrong with it?'); if (reason) await act({ match: m.id, action: 'dispute', reason }) }) }, 'Dispute')), m.disputed && badge('disputed: ' + m.disputed, 'bad')))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Scorepad League', screens, load: async () => { const s = await api('/settings'); return { title: s.league, ...s } } })
guard(() => (q.has('team') ? teamPage(q.get('team')) : q.has('league') ? publicPage() : app.show()))()
