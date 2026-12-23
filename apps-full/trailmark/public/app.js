import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, badge, stat } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const tone = { wishlist: '', planned: 'warn', walked: 'good' }
const hills = () => h('div', { class: 'hills' }, h('i'), h('b'), h('span', {}, '🥾'))
const time = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`)
let watch = null, track = [], started = 0

// The route is a simple drawing of the recorded points; no map tiles are fetched.
function drawing(points) {
  if (points.length < 2) return null
  const ys = points.map((p) => p[0]), xs = points.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs) || 1e-5, ht = Math.max(...ys) - Math.min(...ys) || 1e-5, s = 280 / Math.max(w, ht)
  const c = document.createElement('canvas'); c.width = 300; c.height = 300; c.className = 'route'
  const g = c.getContext('2d'); g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = getComputedStyle(document.body).getPropertyValue('--accent')
  g.beginPath(); points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](10 + (p[1] - Math.min(...xs)) * s, 290 - (p[0] - Math.min(...ys)) * s)); g.stroke()
  return c
}
async function sharedPage(token) {
  const d = await api('/public/walk/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, 'Trailmark')), h('main', { class: 'stack' }, hills(), sheet(d.name, h('p', {}, `${d.area} · ${d.metres / 1000} km · ${d.climb} m up · about ${time(d.estimate)}`), d.stars && h('p', {}, '★'.repeat(d.stars)), d.note && h('p', {}, d.note)))))
}

const tabs = {
  walks: { label: 'Walks', icon: '🥾', async render(state) {
    const d = await api('/overview')
    const plan = (w) => () => { const x = dialog(`Plan ${w.name}`, form([field('Date (empty to unplan)', input('date', { type: 'date', value: w.planned ?? d.today })), h('p', { class: 'muted' }, 'Take: water, food, waterproof, charged phone, and tell someone your route.')], 'Save', async (v) => { await api(`/walks/${w.id}/plan`, 'POST', v); x.close(); await state.show() })) }
    const log = (w) => () => { const got = state.recorded ?? []; const x = dialog(`Walked ${w.name}`, form([field('Date', input('date', { type: 'date', value: d.today })), field('Minutes', input('minutes', { type: 'number', value: state.minutes || w.estimate })), field('Weather', input('weather', { value: 'Dry', required: true })), field('Stars, 1 to 5', input('stars', { type: 'number', value: 4, min: 1, max: 5 })), field('Note', input('note')), got.length > 1 && h('p', { class: 'muted' }, `Route with ${got.length} points will be saved.`)], 'Save walk', async (v) => { await send(`/walks/${w.id}/walked`, 'POST', { ...v, minutes: Number(v.minutes), stars: Number(v.stars), track: got }); state.recorded = []; state.minutes = 0; x.close(); await state.show() })) }
    const share = (w) => guard(async () => { const r = await api(`/walks/${w.id}/share`, 'POST', { on: !w.share }); if (r.share) dialog('Link to this walk', h('input', { value: `${location.origin}/?walk=${r.share}`, readonly: true, onfocus: (e) => e.target.select() })); else toast('No longer shared'); await state.show() })
    return [hills(), ...d.walks.map((w) => sheet('', h('div', { class: 'row between' }, h('h2', {}, w.name), badge(w.stage, tone[w.stage])), h('p', { class: 'muted' }, `${w.area} · ${w.metres / 1000} km · ${w.climb} m · about ${time(w.estimate)}`), w.planned && h('p', {}, `Planned for ${w.planned}`), w.best && h('p', { class: 'muted' }, `Walked ${w.outings.length} time${w.outings.length > 1 ? 's' : ''}, best ${time(w.best)}`), drawing(w.outings.find((o) => o.track.length > 1)?.track ?? []), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: log(w) }, 'Walked it'), h('button', { onclick: plan(w) }, 'Plan'), h('button', { class: 'ghost', onclick: share(w) }, w.share ? 'Unshare' : 'Share'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${w.name}?`)) { await api(`/walks/${w.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))), sheet('Add a walk', form([field('Name', input('name', { required: true })), field('Area', input('area', { required: true })), field('Distance, km', input('km', { type: 'number', step: '0.1', required: true })), field('Climb, m', input('climb', { type: 'number', value: 0 })), field('Note', input('note'))], 'Add to wishlist', async (v) => { await api('/walks', 'POST', { name: v.name, area: v.area, note: v.note, metres: Math.round(Number(v.km) * 1000), climb: Number(v.climb) }); await state.show() }))]
  } },
  record: { label: 'Record', icon: '📍', async render(state) {
    const begin = () => { if (!navigator.geolocation) return toast('This phone will not share its location', true); track = []; started = Date.now(); watch = navigator.geolocation.watchPosition((p) => { if (p.coords.accuracy < 50 && track.length < 3000) track.push([p.coords.latitude, p.coords.longitude]) }, () => toast('Location was not allowed', true), { enableHighAccuracy: true }); state.show() }
    const stop = () => { navigator.geolocation.clearWatch(watch); watch = null; state.recorded = track; state.minutes = Math.max(5, Math.round((Date.now() - started) / 60000)); toast('Now press Walked it on the walk'); state.view = 'walks'; state.show() }
    return sheet('Record a route', h('p', { class: 'muted' }, 'Keep this app open while you walk. The route stays in your account and is never in a shared link.'), h('button', { class: 'primary', onclick: watch === null ? begin : stop }, watch === null ? 'Start recording' : 'Stop'), watch !== null && h('p', {}, 'Recording…'))
  } },
  year: { label: 'Year', icon: '⛰', async render() {
    const d = await api('/overview')
    return h('div', { class: 'stats' }, stat('Walks', d.year.walks), stat('Kilometres', d.year.km), stat('Metres climbed', d.year.climb), stat('Hours out', d.year.hours))
  } },
}

const token = new URLSearchParams(location.search).get('walk')
if (token) guard(() => sharedPage(token))()
else phone({ root, appName: 'Trailmark', tabs }).show()
