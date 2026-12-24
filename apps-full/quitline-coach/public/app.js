import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, badge, bars, stat, money, toCents } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
let waiting = null
const sunrise = () => h('div', { class: 'dawn' }, h('span'))

function waitItOut(state, triggers) {
  const trigger = select('trigger', triggers.map((t) => [t, t]), triggers[0])
  const word = h('p', { class: 'breathe-word' }, 'Breathe in')
  const clock = h('p', { class: 'muted' })
  const start = Date.now()
  const done = (passed) => guard(async () => { clearInterval(waiting); await send('/cravings', 'POST', { trigger: trigger.value, passed }); await state.show() })
  clearInterval(waiting)
  waiting = setInterval(() => { if (!word.isConnected) return clearInterval(waiting); const s = Math.floor((Date.now() - start) / 1000); word.textContent = s % 10 < 4 ? 'Breathe in' : 'Breathe out'; clock.textContent = s < 180 ? `${Math.floor((180 - s) / 60)}:${String((180 - s) % 60).padStart(2, '0')} to outlast it` : 'Three minutes. Most cravings have eased by now.' }, 500)
  swap(state.main ?? document.querySelector('main'), h('div', { class: 'stack centre' }, h('div', { class: 'lungs' }), word, clock, field('What set it off?', trigger), h('button', { class: 'primary', onclick: done(true) }, 'It passed'), h('button', { class: 'ghost', onclick: done(false) }, 'I smoked')))
}

const tabs = {
  today: { label: 'Today', icon: '🌅', async render(state) {
    const d = await api('/quit')
    const q = d.quit
    if (!q) return [sunrise(), sheet('', h('p', {}, 'Set your quit date on the Plan tab.'))]
    const slip = () => { const n = prompt('How many today? (0 takes it back)', '1'); if (n !== null) guard(async () => { await send('/smoked', 'POST', { smoked: Number(n) }); await state.show() })() }
    return [sunrise(), h('p', { class: 'huge' }, q.startsIn ? `${q.startsIn}` : `${q.run}`), h('p', { class: 'muted centre' }, q.startsIn ? 'days until you quit' : 'days smoke-free in a row'), h('button', { class: 'primary big', onclick: () => waitItOut(state, d.triggers) }, 'I want one'), h('div', { class: 'stats' }, stat('Smoke-free days', q.free), stat('Not smoked', q.notSmoked), stat('Saved', money(q.saved, d.currency))), q.why && sheet('Why you are doing this', h('p', {}, q.why)), h('button', { class: 'ghost', onclick: slip }, 'I had a cigarette'), d.helpline && h('p', { class: 'muted centre' }, `Talk to someone: ${d.helpline}`)]
  } },
  patterns: { label: 'Patterns', icon: '📊', async render() {
    const d = await api('/quit'), i = d.insights, q = d.quit
    return [h('div', { class: 'stats' }, stat('Cravings', i.total), stat('Outlasted', i.passed), stat('Worst hour', i.hour === null ? '-' : `${i.hour}:00`)), i.triggers.length ? bars('What sets them off', i.triggers) : sheet('', h('p', {}, 'Log a craving to see patterns.')), q && sheet('Last four weeks', h('div', { class: 'dots' }, q.recent.map((x) => h('span', { class: x.stage.replace(' ', '-'), title: `${x.date} ${x.stage}`, 'aria-label': `${x.date} ${x.stage}` }))))]
  } },
  plan: { label: 'Plan', icon: '📝', async render(state) {
    const d = await api('/quit'), q = d.quit
    return [sheet('Your plan', form([field('Quit date', input('date', { type: 'date', required: true, value: q?.date ?? d.today })), h('div', { class: 'row' }, field('Cigarettes a day', input('perDay', { type: 'number', min: 1, required: true, value: 10 })), field('In a pack', input('packSize', { type: 'number', value: 20 }))), field('Price of a pack', input('packPrice', { type: 'number', step: '0.01', required: true })), field('Why you are doing it', input('why', { value: q?.why ?? '' }))], 'Save', async (v) => { await api('/quit', 'POST', { ...v, packPrice: toCents(v.packPrice) }); await state.show() })), q && sheet('Someone cheering you on?', h('p', {}, 'Their page shows your smoke-free days and nothing else.'), h('a', { href: `/?support=${q.share}`, target: '_blank' }, 'Supporter link')), sheet('', h('p', { class: 'muted' }, 'This is a tracker, not medical care. A pharmacist or doctor can offer treatments that improve your chances.'))]
  } },
}

async function supportPage(token) {
  const d = await api('/public/support/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.service)), h('main', { class: 'stack centre' }, sunrise(), h('h2', {}, `${d.name} has been smoke-free`), h('p', { class: 'huge' }, `${d.free}`), h('p', {}, `days since ${d.date}, ${d.run} in a row. Send them a word.`))))
}

const token = new URLSearchParams(location.search).get('support')
if (token) guard(() => supportPage(token))()
else phone({ root, appName: 'Quitline', tabs }).show()
