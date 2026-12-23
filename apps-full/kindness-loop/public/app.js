import { $, h, api, field, input, form, swap, toast } from '/kit.js'
import { guard, badge, stat } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const loop = () => h('div', { class: 'loop', 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) => h('i', { style: `--i:${i}` })), h('b', {}, '💗'))
const tone = { idea: '', planned: 'warn', done: 'good' }
const checkbox = (name, label) => h('label', { class: 'row' }, input(name, { type: 'checkbox' }), label)

async function cardPage(token) {
  const d = await api('/public/card/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.team)), h('main', { class: 'stack' }, loop(), sheet(`${d.from ?? 'Someone'} did this${d.who ? ` for ${d.who}` : ''}`, h('p', {}, d.what), h('p', { class: 'muted' }, d.date)), d.thanks ? sheet('Thank you said', h('p', {}, d.thanks)) : sheet('Say thank you', form([field('A few words', input('thanks', { required: true }))], 'Send', async (v) => { await api('/public/card/' + token, 'POST', v); await cardPage(token) })), sheet('Keep the loop going', h('p', {}, d.prompt)))))
}

const tabs = {
  today: { label: 'Today', icon: '💗', async render(state) {
    const d = await api('/home')
    const post = (x, body) => guard(async () => { await api(`/deeds/${x.id}`, 'POST', body); await state.show() })
    const box = h('div', {})
    box.append(form([field('The deed', input('what', { required: true, value: state.what ?? '' })), field('For whom (optional)', input('who')), field('Plan it for (leave blank if not yet)', input('plan', { type: 'date', min: d.today })), checkbox('did', 'Already done'), checkbox('shared', 'Show on the team wall')], 'Add', async (v) => { await api('/deeds', 'POST', { what: v.what, who: v.who, plan: v.plan, state: v.did ? 'done' : v.plan ? 'planned' : 'idea', shared: !!v.shared, parent: state.parent }); state.what = ''; state.parent = null; await state.show() }))
    const share = (x) => guard(async () => { const url = `${location.origin}/?thank=${x.token}`; if (navigator.share) return navigator.share({ url }); await navigator.clipboard.writeText(url); toast('Link copied') })
    return [loop(), sheet('Today’s nudge', h('p', {}, d.prompt), h('button', { onclick: () => { state.what = d.prompt; state.show() } }, 'I’ll do this')), sheet(state.parent ? 'Pass it on' : 'A deed', box), ...d.mine.slice(0, 25).map((x) => sheet('', h('div', { class: 'row between' }, h('strong', {}, x.what), badge(x.stage, tone[x.stage])), h('p', { class: 'muted' }, [x.who && `for ${x.who}`, x.plan && x.state === 'planned' && `planned ${x.plan}`, x.done && `done ${x.done}`, x.links > 1 && `loop of ${x.links}`].filter(Boolean).join(' · ')), x.thanks && h('p', {}, `“${x.thanks}”`), h('div', { class: 'row' }, x.state !== 'done' && h('button', { class: 'primary', onclick: post(x, { what: 'done' }) }, 'Done'), x.state === 'done' && h('a', { href: `/?thank=${x.token}`, target: '_blank' }, 'Card'), x.state === 'done' && h('button', { onclick: share(x) }, 'Share card'), h('button', { onclick: post(x, { what: 'share' }) }, x.shared ? 'Take off wall' : 'Put on wall'), h('button', { class: 'ghost', 'aria-label': `Delete ${x.what}`, onclick: guard(async () => { if (confirm('Delete this?')) { await api(`/deeds/${x.id}`, 'DELETE'); await state.show() } }) }, '✕'))))]
  } },
  wall: { label: 'Wall', icon: '🧱', async render(state) {
    const d = await api('/home')
    return [...d.wall.map((w) => sheet('', h('p', {}, w.what), h('p', { class: 'muted' }, [w.by, w.done, w.thanked && 'thanked', w.links > 1 && `loop of ${w.links}`].filter(Boolean).join(' · ')), h('button', { onclick: () => { state.parent = w.id; state.what = w.what; state.show('today') } }, 'Pass it on'))), !d.wall.length && sheet('', h('p', {}, 'Shared deeds appear here.'))]
  } },
  mine: { label: 'My loop', icon: '🔁', async render() {
    const d = await api('/home')
    return [loop(), h('div', { class: 'stats' }, stat('Weeks running', d.weeks), stat('Deeds done', d.mine.filter((x) => x.state === 'done').length), stat('Thank-yous', d.thanked)), sheet('', h('p', { class: 'muted' }, 'No points and no leaderboard. Only you see your count.'))]
  } },
}

const token = new URLSearchParams(location.search).get('thank')
if (token) guard(() => cardPage(token))()
else phone({ root, appName: 'Kindness Loop', tabs }).show()
