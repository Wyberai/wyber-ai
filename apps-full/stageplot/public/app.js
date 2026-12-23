import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
let openId = null, tab = 'cues', timer
const mmss = (s) => `${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(s) % 60).padStart(2, '0')}`
const late = (d) => (Math.abs(d) < 30 ? badge('on time', 'good') : badge(`${mmss(d)} ${d > 0 ? 'late' : 'early'}`, d > 0 ? 'bad' : 'warn'))

function cueSheet(state, s, again) {
  const live = s.cues.findIndex((c) => c.id === s.live_cue)
  const running = s.started && !s.ended
  const fire = guard(async () => { try { await api(`/shows/${s.id}/go`, 'POST', { expect: s.live_cue }) } finally { await again() } })
  const clock = h('b', { class: 'clock' })
  const tick = () => { if (!clock.isConnected && clock.dataset.on) return clearInterval(timer); clock.dataset.on = clock.isConnected ? '1' : ''; if (live >= 0) { const left = s.cues[live].seconds - Math.round((Date.now() - s.live_since) / 1000); clock.textContent = (left < 0 ? '+' : '') + mmss(left); clock.classList.toggle('over', left < 0) } }
  clearInterval(timer); tick(); if (running) timer = setInterval(tick, 500)
  return [h('div', { class: 'desk' }, h('div', {}, h('small', {}, s.ended ? 'Finished' : running ? 'Now' : 'Standing by'), h('strong', {}, live >= 0 ? s.cues[live].label : s.cues[0]?.label ?? 'No cues'), h('span', { class: 'muted' }, s.cues[live + 1] ? 'Next: ' + s.cues[live + 1].label : '')), clock, !s.ended && s.cues.length > 0 && h('button', { class: 'go', onclick: fire }, live === s.cues.length - 1 && running ? 'END' : 'GO')),
    h('div', { class: 'row' }, h('span', {}, `Ends about ${s.finish}`), running && late(s.drift), s.over > 0 && badge(`${s.over} min past curfew`, 'bad'), state.me.role === 'owner' && !!s.started && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm('Reset the show?')) return; await api(`/shows/${s.id}/reset`, 'POST', {}); await again() }) }, 'Reset')),
    table(['Time', 'Dept', 'Cue', 'Length', 'Ran', ''], s.cues.map((c, i) => h('tr', { class: c.id === s.live_cue ? 'live' : c.ran != null ? 'done' : '' }, h('td', {}, c.at), h('td', {}, h('span', { class: 'dept ' + c.dept }, c.dept)), h('td', {}, c.label, !!c.note && h('small', { class: 'muted' }, ' — ' + c.note)), h('td', {}, mmss(c.seconds)), h('td', {}, c.ran == null ? '' : mmss(c.ran)), h('td', {}, !running && h('span', { class: 'row' }, ...[[-1, '↑'], [1, '↓']].map(([by, sign]) => h('button', { class: 'ghost', 'aria-label': 'Move', onclick: guard(async () => { await api(`/cues/${c.id}/move`, 'POST', { by }); await again() }) }, sign)), h('button', { class: 'ghost', 'aria-label': 'Delete', onclick: guard(async () => { await api('/cues/' + c.id, 'DELETE'); await again() }) }, '×'))))), 'Add the first cue.'),
    !running && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Department', select('dept', ['sound', 'light', 'video', 'stage'].map((d) => [d, d]), 'stage')), field('Cue', input('label', { required: true })), field('Seconds', input('seconds', { type: 'number', value: 180 })), field('Note', input('note')))], 'Add cue', async (v) => { await api(`/shows/${s.id}/cues`, 'POST', { ...v, seconds: Number(v.seconds) }); await again() }))]
}

function plot(s, again) {
  const stage = h('div', { class: 'stage' }, h('span', { class: 'front' }, 'audience'))
  for (const it of s.items) {
    const el = h('button', { class: 'item ' + it.kind, style: `left:${it.x}%;top:${it.y}%`, title: 'Drag to move, double-click to remove' }, it.label)
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); let moved = false
      const move = (ev) => { const r = stage.getBoundingClientRect(); moved = true; it.x = Math.round(Math.min(100, Math.max(0, (ev.clientX - r.left) / r.width * 100))); it.y = Math.round(Math.min(100, Math.max(0, (ev.clientY - r.top) / r.height * 100))); el.style.left = it.x + '%'; el.style.top = it.y + '%' }
      el.onpointermove = move; el.onpointerup = guard(async () => { el.onpointermove = null; if (moved) await api('/items/' + it.id, 'PATCH', { x: it.x, y: it.y }) }) })
    el.addEventListener('dblclick', guard(async () => { await api('/items/' + it.id, 'DELETE'); await again() }))
    stage.append(el)
  }
  return [stage, h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('What', select('kind', ['mic', 'amp', 'monitor', 'drums', 'keys', 'riser', 'light'].map((k) => [k, k]), 'mic')), field('Label', input('label', { required: true })))], 'Place on stage', async (v) => { await api(`/shows/${s.id}/items`, 'POST', v); await again() }))]
}

const crew = (s, again) => [table(['Call', 'Name', 'Role', 'Arrived'], s.calls.map((c) => tr([c.time, c.name, c.role, h('input', { type: 'checkbox', checked: c.here ? true : null, 'aria-label': c.name + ' arrived', onchange: guard(async (e) => { await api('/calls/' + c.id, 'PATCH', { here: e.target.checked }) }) })])), 'Nobody called yet.'),
  h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Role', input('role', { required: true })), field('Call time', input('time', { type: 'time', required: true })))], 'Add to call', async (v) => { await api(`/shows/${s.id}/calls`, 'POST', v); await again() }))]

async function running(state) {
  const s = await api('/shows/' + openId)
  const again = () => state.show()
  const views = { cues: ['Cue sheet', () => cueSheet(state, s, again)], plot: ['Stage plot', () => plot(s, again)], crew: ['Crew call', () => crew(s, again)] }
  const copy = () => { const d = dialog('Run it again', form([field('Date', input('date', { type: 'date', required: true }))], 'Copy show', async (v) => { openId = (await api(`/shows/${s.id}/copy`, 'POST', v)).id; d.close(); await again() })) }
  return [head(`${s.title} · ${s.date}`, h('button', { onclick: () => { openId = null; state.show() } }, 'All shows'), h('a', { href: '/?board=' + s.token, target: '_blank' }, 'Backstage board'), state.me.role === 'owner' && h('button', { onclick: copy }, 'Copy')), h('div', { class: 'row' }, Object.entries(views).map(([k, [label]]) => h('button', { class: tab === k ? 'primary' : '', onclick: () => { tab = k; state.show() } }, label))), views[tab][1]()]
}

const screens = {
  shows: { label: 'Shows', async render(state) {
    if (openId) return running(state)
    const rows = await api('/shows')
    const add = () => { const d = dialog('New show', form([field('Title', input('title', { required: true })), field('Date', input('date', { type: 'date', required: true })), field('Start', input('start', { type: 'time', required: true, value: '19:30' })), field('Curfew', input('curfew', { type: 'time', value: '23:00' }))], 'Create', async (v) => { openId = (await api('/shows', 'POST', v)).id; d.close(); await state.show() })) }
    return [head('Shows', state.me.role === 'owner' && h('button', { class: 'primary', onclick: add }, 'New show')), h('div', { class: 'posters' }, rows.map((s) => h('button', { class: 'poster', onclick: () => { openId = s.id; tab = 'cues'; state.show() } }, h('small', {}, s.date), h('b', {}, s.title), h('span', {}, s.start), badge(s.live_cue ? 'running' : s.ended ? 'finished' : 'ready', s.live_cue ? 'bad' : s.ended ? '' : 'good')))), !rows.length && h('p', { class: 'muted' }, 'Create your first show.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Venue'), form([field('Name', input('venue', { value: state.data.venue, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function board(token) {
  const b = await api('/public/board/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, `${b.venue} · ${b.date}`), h('h1', {}, b.title), h('p', {}, `Starts ${b.start}, ends about ${b.finish} `, b.ended ? badge('finished', '') : b.live && late(b.drift)),
    table(['Time', 'Dept', 'Cue'], b.cues.map((c) => h('tr', { class: c.id === b.live ? 'live' : '' }, h('td', {}, c.at), h('td', {}, c.dept), h('td', {}, c.label))), ''), h('h2', {}, 'Calls'), table(['Time', 'Name', 'Role'], b.calls.map((c) => tr([c.time, c.name, c.role])), '')))
  setTimeout(guard(() => board(token)), 4000)
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Stageplot', screens, load: async () => { const s = await api('/settings'); return { title: s.venue, ...s } } })
guard(() => (q.has('board') ? board(q.get('board')) : app.show()))()
// Everyone follows the caller: refresh a running cue sheet every few seconds.
setInterval(() => { if (openId && tab === 'cues' && $('.desk') && $('.go') && !document.querySelector('dialog[open]') && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName) && $('.clock')?.textContent) app.show() }, 4000)
