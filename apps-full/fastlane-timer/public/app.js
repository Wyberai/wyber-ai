import { $, h, api, dialog, field, input, select, form } from '/kit.js'
import { guard, badge, bars } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const hm = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` }
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
let tick

const tabs = {
  timer: { label: 'Timer', icon: '⏱', async render(state) {
    const d = await api('/overview')
    clearInterval(tick)
    const note = () => sheet('Before you start', h('p', {}, 'Fasting is not right for everyone. Do not use this if you are under 18, pregnant or breastfeeding, have had an eating disorder, or take medicine for diabetes. Ask a doctor if unsure. Stop if you feel unwell.'), form([field('Pattern', select('hours', d.patterns.map((p) => [p.hours, p.name]), d.hours)), h('label', { class: 'row' }, input('adult', { type: 'checkbox', required: true }), 'This is safe for me')], 'Save', async (v) => { await api('/aim', 'POST', { hours: Number(v.hours), adult: !!v.adult }); await state.show() }))
    if (!d.adult) return note()
    const c = d.current, offset = d.now - Date.now()
    const face = h('strong'), label = h('span'), dial = h('div', { class: 'dial' }, h('div', {}, face, label))
    const draw = () => { const t = Date.now() + offset; if (!c) { face.textContent = `${d.hours} h`; label.textContent = 'eating window' } else if (c.starts > t) { face.textContent = hm(c.starts - t); label.textContent = 'until the fast begins'; dial.style.setProperty('--p', 0) } else { const gone = t - c.starts, goal = c.hours * 3600000; face.textContent = hm(gone); label.textContent = gone >= goal ? 'aim reached' : `${hm(goal - gone)} to go`; dial.style.setProperty('--p', Math.min(100, (gone / goal) * 100)) } }
    draw(); tick = setInterval(() => dial.isConnected && draw(), 1000)
    const later = () => { const x = dialog('Set the start', form([field('Starts', input('at', { type: 'datetime-local', required: true }))], 'Set', async (v) => { await api('/start', 'POST', v); x.close(); await state.show() })) }
    const end = () => { const x = dialog('End the fast', form([field('How did it feel?', select('feel', ['Fine', 'Good', 'Hungry', 'Headache', 'Dizzy'].map((f) => [f, f]), 'Fine'))], 'End it', async (v) => { await send('/stop', 'POST', v); x.close(); await state.show() })) }
    return [dial, c ? h('button', { class: 'primary', onclick: c.starts > d.now ? guard(async () => { await api('/stop', 'POST', {}); await state.show() }) : end }, c.starts > d.now ? 'Cancel it' : 'End fast') : h('div', { class: 'stack' }, h('button', { class: 'primary', onclick: guard(async () => { await send('/start', 'POST', {}); await state.show() }) }, 'Start fasting'), h('button', { onclick: later }, 'Set a different start')), h('p', { class: 'muted' }, 'Drink water. Stop if you feel faint or unwell.')]
  } },
  history: { label: 'History', icon: '📈', async render(state) {
    const d = await api('/overview')
    return [sheet('', h('h2', {}, `${d.reached}% reached · ${d.streak} in a row`)), bars('Hours fasted', d.past.slice(0, 10).reverse().map((f) => ({ name: day(f.ends), value: f.length })), (v) => `${v} h`), ...d.past.map((f) => sheet('', h('div', { class: 'row between' }, h('span', {}, day(f.ends)), badge(`${f.length} of ${f.hours} h`, f.reached ? 'good' : 'warn')), h('div', { class: 'row between' }, h('span', { class: 'muted' }, f.feel), h('button', { class: 'ghost', onclick: guard(async () => { await api(`/fasts/${f.id}`, 'DELETE'); await state.show() }) }, 'Delete'))))]
  } },
  pattern: { label: 'Pattern', icon: '⚖', async render(state) {
    const d = await api('/overview')
    return sheet('Your pattern', form([field('Fast : eat', select('hours', d.patterns.map((p) => [p.hours, p.name]), d.hours)), h('label', { class: 'row' }, input('adult', { type: 'checkbox', checked: d.adult, required: true }), 'This is safe for me')], 'Save', async (v) => { await api('/aim', 'POST', { hours: Number(v.hours), adult: !!v.adult }); state.view = 'timer'; await state.show() }), h('p', { class: 'muted' }, 'Fasts longer than 18 hours are not offered.'))
  } },
}

phone({ root: $('#root'), appName: 'Fastlane Timer', tabs }).show()
