import { $, h, api, toast, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const STAGES = ['idea', 'scripted', 'filmed', 'edited', 'published']
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function prompter(v) {
  const roll = h('div', { class: 'roll', style: `animation-duration:${Math.max(10, v.seconds)}s` }, v.script)
  const box = h('dialog', { class: 'prompter', onclose: () => box.remove() }, h('button', { onclick: () => box.close() }, 'Close'), h('button', { onclick: () => roll.classList.toggle('paused') }, 'Pause'), h('div', { class: 'glass' }, roll))
  document.body.append(box); box.showModal()
}

async function open(state, id) {
  const v = await api('/videos/' + id)
  const again = async () => { d.close(); await state.show(); await open(state, id) }
  const post = async (what, body) => { await api(`/videos/${id}/${what}`, 'POST', body); await again() }
  const at = STAGES.indexOf(v.stage)
  const d = dialog(v.title, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(v.stage, v.stage === 'published' ? 'good' : 'warn'), h('span', {}, `${v.words} spoken words · about ${mmss(v.seconds)}`), v.sponsor && badge(`${v.sponsor} ${cash(v.fee)}`)),
    form([field('Title', input('title', { value: v.title, required: true })), field('Hook', input('hook', { value: v.hook })), field('Script ([directions] are not counted)', h('textarea', { name: 'script', rows: 10 }, v.script)), h('div', { class: 'row' }, field('Publish on', input('publish', { type: 'date', value: v.publish ?? '' })), field('Sponsor', input('sponsor', { value: v.sponsor })), field('Sponsor fee', input('fee', { type: 'number', step: '0.01', value: v.fee / 100 })))], 'Save', async (x) => { await api('/videos/' + id, 'PATCH', { ...x, fee: toCents(x.fee || 0) }); toast('Saved'); await again() }),
    v.script && h('button', { onclick: () => prompter(v) }, 'Teleprompter'),
    h('h3', {}, 'Shot list'), h('ul', { class: 'shots' }, v.shotList.map((s) => h('li', {}, h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: s.done ? true : null, onchange: guard(async (e) => { await api('/shots/' + s.id, 'POST', { done: e.target.checked }); await again() }) }), badge(s.kind), s.what)))),
    form([h('div', { class: 'row' }, field('Shot', input('what', { required: true })), field('Kind', select('kind', ['A-roll', 'B-roll', 'Screen', 'Graphic'].map((k) => [k, k]), 'B-roll')))], 'Add shot', (x) => post('shots', x)),
    h('h3', {}, 'Before publishing'), v.checklist.map((c) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: c.done ? true : null, onchange: guard((e) => post('check', { item: c.item, done: e.target.checked })) }), c.item)),
    v.stage === 'published' ? [h('a', { href: v.url, target: '_blank', rel: 'noopener noreferrer' }, 'Watch'), form([h('div', { class: 'row' }, field('Views', input('views', { type: 'number', value: v.views })), field('Average % watched', input('watch', { type: 'number', value: v.watch })), field('Earnings', input('earned', { type: 'number', step: '0.01', value: v.earned / 100 })))], 'Save results', (x) => post('stats', { views: Number(x.views), watch: Number(x.watch), earned: toCents(x.earned || 0) }))]
      : h('div', { class: 'row' }, at > 0 && h('button', { onclick: guard(() => post('stage', { stage: STAGES[at - 1] })) }, '‹ Back to ' + STAGES[at - 1]), h('button', { class: 'primary', onclick: guard(async () => { const next = STAGES[at + 1]; const url = next === 'published' ? prompt('Link to the video') : undefined; if (next === 'published' && !url) return; await post('stage', { stage: next, url }) }) }, `Mark ${STAGES[at + 1]} ›`))))
}

const screens = {
  pipe: { label: 'Pipeline', async render(state) {
    const rows = await api('/videos')
    const add = () => { const d = dialog('New idea', form([field('Working title', input('title', { required: true })), field('Hook', input('hook')), h('div', { class: 'row' }, field('Interest 1–5', input('interest', { type: 'number', min: 1, max: 5, value: 3 })), field('Effort 1–5', input('effort', { type: 'number', min: 1, max: 5, value: 3 })))], 'Add', async (v) => { await api('/videos', 'POST', { ...v, interest: Number(v.interest), effort: Number(v.effort) }); d.close(); await state.show() })) }
    return [head('Pipeline', h('button', { class: 'primary', onclick: add }, 'New idea')), STAGES.map((st) => { const list = rows.filter((v) => v.stage === st).sort((a, b) => (st === 'idea' ? b.score - a.score : 0)); return h('section', { class: 'strip' }, h('h3', {}, `${st} · ${list.length}`), h('div', { class: 'reel' }, list.map((v) => h('button', { class: 'frame ' + st, onclick: guard(() => open(state, v.id)) }, h('b', {}, v.title), h('small', {}, st === 'idea' ? `score ${v.score}` : st === 'published' ? `${v.views.toLocaleString()} views · ${v.watch}% watched` : `${mmss(v.seconds)}${v.shots ? ` · ${v.shotsDone}/${v.shots} shots` : ''}`), v.publish && h('small', {}, v.publish))), !list.length && h('span', { class: 'muted' }, '—'))) })]
  } },
  weeks: { label: 'Schedule', async render() {
    const rows = await api('/cadence')
    return [head('Schedule'), table(['Week of', 'Videos', 'Gap'], rows.map((w) => tr([w.week, h('span', {}, w.videos.map((v) => h('div', {}, `${v.publish} · ${v.title} `, badge(v.stage)))), w.short ? badge(`${w.short} short`, 'bad') : badge('covered', 'good')])), '')]
  } },
  money: { label: 'Results', async render() {
    const rows = (await api('/videos')).filter((v) => v.stage === 'published')
    const total = rows.reduce((n, v) => n + v.earned + v.fee, 0)
    return [head('Results', h('b', {}, `${cash(total)} in total`)), table(['Video', 'Out', 'Views', 'Watched', 'Earnings', 'Sponsor'], rows.sort((a, b) => b.views - a.views).map((v) => tr([v.title, v.publish, v.views.toLocaleString(), v.watch + '%', cash(v.earned), v.fee ? `${v.sponsor} ${cash(v.fee)}` : '—'])), 'Nothing published yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Channel'), form([field('Name', input('channel', { value: s.channel, required: true })), field('Videos a week', input('perWeek', { type: 'number', value: s.perWeek })), field('Speaking pace, words a minute', input('wpm', { type: 'number', value: s.wpm })), field('Publish checklist, comma separated', input('checklist', { value: s.checklist })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Scriptbay', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.channel, ...s } } })
guard(() => app.show())()
