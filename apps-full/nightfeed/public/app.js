import { $, h, api } from '/kit.js'
import { guard, badge, bars, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

let ticking = null
const moon = () => h('div', { class: 'night' }, h('span', { class: 'moon' }), ...Array.from({ length: 9 }, (_, i) => h('i', { style: `--i:${i}; left:${(i * 37 + 9) % 95}%; top:${(i * 53 + 11) % 70}%` })))
const hhmm = (t) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
const span = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min` }

const tabs = {
  now: { label: 'Now', icon: '🌙', async render(state) {
    const d = await api('/night')
    const add = (body) => guard(async () => { await send('/events', 'POST', body); await state.show() })
    const stop = (kind) => guard(async () => { await send('/events/stop', 'POST', { kind }); await state.show() })
    const last = d.recent.find((e) => e.kind === 'feed')
    const clock = h('p', { class: 'since' })
    const tick = () => { if (!clock.isConnected && clock.textContent) return clearInterval(ticking); clock.textContent = d.feeding ? span(Date.now() - d.feeding.started) : last ? span(Date.now() - last.started) : '-' }
    clearInterval(ticking); ticking = setInterval(tick, 15000); tick()
    return [moon(), h('p', { class: 'muted centre' }, d.feeding ? `Feeding, ${d.feeding.detail}` : `Since ${d.baby}’s last feed started`), clock, d.next && !d.feeding && h('p', { class: 'centre' }, `Next likely about ${hhmm(d.next)}`), d.feeding && h('button', { class: 'huge primary', onclick: stop('feed') }, 'Feed done'), h('div', { class: 'pads' }, ['left', 'right'].map((s) => h('button', { class: 'huge', onclick: add({ kind: 'feed', detail: s }) }, s === 'left' ? 'Left' : 'Right', d.lastSide === s && h('small', {}, 'last time'))), h('button', { class: 'huge', onclick: () => { const ml = prompt('How many ml?', '90'); if (ml) add({ kind: 'feed', detail: 'bottle', ml })() } }, 'Bottle'), h('button', { class: 'huge', onclick: d.sleeping ? stop('sleep') : add({ kind: 'sleep', detail: new Date().getHours() >= 19 || new Date().getHours() < 7 ? 'night' : 'nap' }) }, d.sleeping ? 'Woke' : 'Asleep', d.sleeping && h('small', {}, `since ${hhmm(d.sleeping.started)}`))), h('div', { class: 'row' }, ['wet', 'dirty', 'both'].map((n) => h('button', { onclick: add({ kind: 'nappy', detail: n }) }, `Nappy: ${n}`)))]
  } },
  log: { label: 'Log', icon: '📜', async render(state) {
    const d = await api('/night')
    return [...d.recent.map((e) => h('div', { class: 'card row between' }, h('span', {}, `${hhmm(e.started)} · ${e.kind} · ${e.detail}${e.ml ? ` · ${e.ml} ml` : ''}${e.ended > e.started ? ` · ${span(e.ended - e.started)}` : ''}`, h('small', { class: 'muted' }, ` ${e.who}`)), h('span', { class: 'row' }, !e.ended && badge('running', 'warn'), h('button', { class: 'ghost', 'aria-label': 'Delete entry', onclick: guard(async () => { if (confirm('Delete this entry?')) { await api(`/events/${e.id}`, 'DELETE'); await state.show() } }) }, '✕')))), !d.recent.length && sheet('', h('p', {}, 'Nothing logged yet.')), h('button', { onclick: guard(async () => downloadCsv('nightfeed.csv', (await api('/export')).rows)) }, 'Download the log')]
  } },
  week: { label: 'Week', icon: '📊', async render() {
    const d = await api('/night')
    const chart = (title, key) => bars(title, d.totals.map((t) => ({ name: t.date.slice(5), value: t[key] })))
    return [chart('Feeds a day', 'feeds'), chart('Nappies a day', 'nappies'), chart('Sleep, hours', 'sleep'), sheet('', h('p', { class: 'muted' }, 'A log to share with a midwife or doctor. It does not say what is normal for your baby.'))]
  } },
}

phone({ root: $('#root'), appName: 'Nightfeed', tabs }).show()
