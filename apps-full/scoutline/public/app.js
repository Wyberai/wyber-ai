import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
let current = null, picked = new Set()
const MEASURES = ['technique', 'pace', 'reading', 'attitude']
const tone = { spotted: '', following: 'warn', trial: 'warn', signed: 'good', released: 'bad' }
const COLOURS = ['#22d3a6', '#ffb020', '#ff5d8f']

// Four measures on a diamond, one outline per player.
function radar(sets, size = 220) {
  const ns = 'http://www.w3.org/2000/svg', c = size / 2, r = c - 30
  const el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e }
  const at = (i, v) => { const a = -Math.PI / 2 + i * Math.PI / 2; return `${(c + Math.cos(a) * r * v / 10).toFixed(1)},${(c + Math.sin(a) * r * v / 10).toFixed(1)}` }
  const svg = el('svg', { viewBox: `0 0 ${size} ${size}`, class: 'radar', role: 'img', 'aria-label': 'Scores by measure' })
  for (const ring of [2.5, 5, 7.5, 10]) svg.append(el('polygon', { class: 'grid', points: MEASURES.map((_, i) => at(i, ring)).join(' ') }))
  sets.forEach((s, n) => svg.append(el('polygon', { class: 'shape', style: `stroke:${COLOURS[n]};fill:${COLOURS[n]}33`, points: MEASURES.map((m, i) => at(i, s[m])).join(' ') })))
  MEASURES.forEach((m, i) => { const [x, y] = at(i, 12).split(','); const t = el('text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }); t.textContent = m; svg.append(t) })
  return svg
}

async function playerScreen(state) {
  const p = await api('/players/' + current)
  const boss = state.me.role === 'owner'
  const { today } = await api('/players')
  const move = (stage) => guard(async () => { let consent; if (['trial', 'signed'].includes(stage) && p.minor && !p.consent) { consent = prompt('They are under 18. Who gave consent, and how?'); if (!consent) return } await api(`/players/${p.id}/stage`, 'POST', { stage, consent }); await state.show() })
  const score = (m) => field(m, input(m, { type: 'number', min: 1, max: 10, value: 6, required: true }))
  return [head(p.name, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Players')), h('div', { class: 'row' }, badge(p.stage, tone[p.stage]), h('span', {}, `${p.position} · ${p.age} · ${p.team}`), p.minor && badge('under 18', 'warn'), p.consent && h('small', {}, 'consent: ' + p.consent)),
    h('div', { class: 'split' }, h('div', { class: 'card stack' }, p.reports ? [radar([p.average]), h('b', {}, `${p.overall} overall from ${p.reports} report(s), ${p.scouts} scout(s)`)] : h('p', {}, 'No reports yet.'), boss && h('div', { class: 'row' }, p.stage === 'following' && h('button', { class: 'primary', onclick: move('trial') }, 'Invite to trial'), p.stage === 'trial' && h('button', { class: 'primary', onclick: move('signed') }, 'Sign'), ['spotted', 'following', 'trial'].includes(p.stage) && h('button', { onclick: move('released') }, 'Not for us'), p.stage === 'released' && h('button', { onclick: move('following') }, 'Look again'), h('button', { onclick: guard(async () => { if (!confirm(`Erase everything about ${p.name}? This cannot be undone.`)) return; await api(`/players/${p.id}/erase`, 'POST', {}); current = null; await state.show() }) }, 'Erase record'))),
      h('div', { class: 'card' }, h('h2', {}, 'Add a report'), form([h('div', { class: 'row' }, field('Match', input('match', { required: true })), field('Date', input('date', { type: 'date', value: today, max: today }))), h('div', { class: 'row' }, MEASURES.map(score)), field('What you saw', h('textarea', { name: 'words', rows: 4, required: true })), field('Verdict', select('verdict', [['follow', 'Keep following'], ['trial', 'Trial'], ['leave', 'Leave it']], 'follow'))], 'Save report', async (v) => { await api(`/players/${p.id}/reports`, 'POST', { ...v, ...Object.fromEntries(MEASURES.map((m) => [m, Number(v[m])])) }); await state.show() }))),
    p.history.map((r) => h('article', { class: 'card' }, h('small', {}, `${r.date} · ${r.match} · ${r.who}`), h('p', {}, r.words), h('small', {}, `${MEASURES.map((m) => `${m} ${r[m]}`).join(' · ')} · ${r.verdict}`)))]
}

const screens = {
  players: { label: 'Players', async render(state) {
    if (current) return playerScreen(state)
    const d = await api('/players')
    const add = () => { const x = dialog('New player', form([field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Year of birth', input('born', { type: 'number', required: true })), field('Position', input('position', { required: true })), field('Current team', input('team')))], 'Add', async (v) => { const r = await api('/players', 'POST', { ...v, born: Number(v.born) }); x.close(); current = r.id; await state.show() })) }
    const chosen = d.players.filter((p) => picked.has(p.id) && p.reports)
    const open = (p) => guard(async () => { current = p.id; await state.show() })
    return [head('Players', h('button', { class: 'primary', onclick: add }, 'New player')), chosen.length > 1 && h('div', { class: 'card compare' }, radar(chosen.map((p) => p.average), 260), h('div', {}, chosen.map((p, i) => h('p', {}, h('i', { class: 'key', style: `background:${COLOURS[i]}` }), ` ${p.name} · ${p.overall}`)))),
      h('div', { class: 'pitch' }, ['spotted', 'following', 'trial', 'signed'].map((s) => h('section', {}, h('h2', {}, s), d.players.filter((p) => p.stage === s).map((p) => h('div', { class: 'chip' }, h('button', { onclick: open(p) }, h('b', {}, p.name), h('small', {}, `${p.position} · ${p.age}${p.overall ? ' · ' + p.overall : ''}`)), p.reports > 0 && h('label', {}, h('input', { type: 'checkbox', checked: picked.has(p.id) ? true : null, onchange: guard(async (e) => { if (e.target.checked && picked.size >= 3) { e.target.checked = false; return toast('Compare up to three', 'bad') } e.target.checked ? picked.add(p.id) : picked.delete(p.id); await state.show() }) }), ' compare')))))), table(['Released', 'Position', 'Note'], d.players.filter((p) => p.stage === 'released').map((p) => tr([p.name, p.position, p.note], open(p))), 'Nobody released.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: state.data.club, required: true })), field('Reports needed before a trial', input('minReports', { type: 'number', value: state.data.minReports }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Scoutline', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => app.show())()
