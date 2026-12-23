import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, badge, bars, stat, downloadCsv } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { untried: '', project: 'warn', working: 'warn', sent: 'good' }
const holds = () => h('div', { class: 'wall' }, Array.from({ length: 7 }, (_, i) => h('i', { style: `--i:${i}` })), h('span', {}, '🧗'))

const tabs = {
  wall: { label: 'Wall', icon: '🧗', async render(state) {
    const d = await api('/climb')
    const go = (r, body) => guard(async () => { await send(`/routes/${r.id}/go`, 'POST', body); await state.show() })
    const more = (r) => () => { const x = dialog(r.name, form([field('Tries', input('tries', { type: 'number', value: 1, min: 1 })), h('label', { class: 'row' }, input('sent', { type: 'checkbox' }), 'Topped it'), field('Beta or note', input('note'))], 'Log', async (v) => { x.close(); await go(r, { tries: v.tries, sent: !!v.sent, note: v.note })() })) }
    const live = d.routes.filter((r) => !r.gone)
    const walls = [...new Set(live.map((r) => r.wall))]
    return [holds(), h('p', { class: 'muted' }, `Today: ${d.today.n} logged, ${d.today.s} sent`), ...walls.map((w) => h('div', { class: 'stack' }, h('h2', {}, w), live.filter((r) => r.wall === w).map((r) => sheet('', h('div', { class: 'row between' }, h('strong', {}, h('span', { class: 'dot', style: `background:${r.colour.toLowerCase()}` }), `V${r.grade} ${r.name}`), badge(r.flash ? 'flash' : r.stage === 'untried' ? 'new' : r.stage, tone[r.stage])), (r.tries > 0 || r.note) && h('p', { class: 'muted' }, [r.tries && `${r.tries} tries`, r.note].filter(Boolean).join(' · ')), h('div', { class: 'row' }, h('button', { onclick: go(r, { tries: 1, sent: false }) }, 'Fell'), h('button', { class: 'primary', onclick: go(r, { tries: 1, sent: true }) }, 'Sent'), h('button', { class: 'ghost', onclick: more(r) }, 'More'), r.stage !== 'sent' && h('button', { class: 'ghost', onclick: guard(async () => { await send(`/routes/${r.id}/project`, 'POST', {}); await state.show() }) }, '★')))))), !live.length && sheet('', h('p', {}, 'Add routes on the Setting tab.'))]
  } },
  log: { label: 'Progress', icon: '📈', async render() {
    const d = await api('/climb'), s = d.stats
    return [ring(s.sent, d.routes.filter((r) => !r.gone || r.stage === 'sent').length, 'sent'), h('div', { class: 'stats' }, stat('Hardest', s.hardest === null ? '-' : `V${s.hardest}`), stat('Flashes', s.flashes), stat('Days out', s.days)), s.pyramid.length ? bars('Grade pyramid', s.pyramid) : sheet('', h('p', {}, 'Top something to start the pyramid.')), h('button', { onclick: guard(async () => downloadCsv('climbs.csv', (await api('/export')).rows)) }, 'Download my log')]
  } },
  set: { label: 'Setting', icon: '🔩', async render(state) {
    const d = await api('/climb')
    const walls = [...new Set(d.routes.filter((r) => !r.gone).map((r) => r.wall))]
    return [sheet('Add a route', form([field('Wall', input('wall', { required: true, value: state.wall ?? '' })), field('Name', input('name', { required: true })), h('div', { class: 'row' }, field('Hold colour', select('colour', ['Red', 'Blue', 'Green', 'Yellow', 'Purple', 'Orange', 'Black', 'Pink'].map((c) => [c, c]), 'Red')), field('Grade, V', input('grade', { type: 'number', min: 0, max: 9, value: 2 })))], 'Add route', async (v) => { state.wall = v.wall; await api('/routes', 'POST', { ...v, grade: Number(v.grade) }); await state.show() })), state.me.role === 'owner' && walls.length > 0 && sheet('Wall reset', h('p', { class: 'muted' }, 'Retires every route on the wall. Your sends stay in the log.'), h('div', { class: 'row' }, walls.map((w) => h('button', { onclick: guard(async () => { if (confirm(`Reset ${w}?`)) { await api('/walls/reset', 'POST', { wall: w }); await state.show() } }) }, `Reset ${w}`))))]
  } },
}

phone({ root: $('#root'), appName: 'Climbtick', tabs }).show()
