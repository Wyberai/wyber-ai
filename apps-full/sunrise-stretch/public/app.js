import { $, h, api, field, input, form, swap } from '/kit.js'
import { guard, badge, stat } from '/ui.js'
import { phone, sheet } from '/phone.js'

let ticking = null
const sunrise = () => h('div', { class: 'morning' }, h('i'), h('span', {}, '🧘'))
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const rate = (question, then) => { const main = document.querySelector('main'); swap(main, sunrise(), sheet(question, h('div', { class: 'row' }, [1, 2, 3, 4, 5].map((n) => h('button', { onclick: guard(() => then(n)) }, `${n}`))), h('p', { class: 'muted' }, '1 loose, 5 very stiff'))) }

function begin(r, state) {
  rate('How stiff do you feel?', async (stiff) => {
    const m = await api(`/routines/${r.id}/start`, 'POST', { stiff })
    const name = h('h2', {}), how = h('p', {}), clock = h('p', { class: 'clock' }), bar = h('div', { class: 'bar' }, h('i'))
    const stage = h('div', { class: 'card centre' }, name, how, clock, bar)
    const began = Date.now()
    const tick = () => {
      if (!stage.isConnected) return clearInterval(ticking)
      let t = (Date.now() - began) / 1000, i = 0
      while (i < r.steps.length && t >= r.steps[i].seconds) t -= r.steps[i++].seconds
      if (i >= r.steps.length) { clearInterval(ticking); return rate('And now?', async (after) => { await api(`/mornings/${m.id}/finish`, 'POST', { stiff: after }); await state.show() }) }
      const s = r.steps[i]
      name.textContent = s.name; how.textContent = s.how; clock.textContent = Math.ceil(s.seconds - t); bar.firstChild.style.width = `${(t / s.seconds) * 100}%`
    }
    swap(document.querySelector('main'), stage, h('button', { onclick: () => { clearInterval(ticking); state.show() } }, 'Stop'))
    clearInterval(ticking); ticking = setInterval(tick, 250); tick()
  })
}

const tabs = {
  stretch: { label: 'Stretch', icon: '🌅', async render(state) {
    const d = await api('/home')
    return [sunrise(), h('p', { class: 'centre muted' }, `${d.streak} mornings in a row`), ...d.routines.map((r) => sheet('', h('div', { class: 'row between' }, h('strong', {}, r.name), badge(r.stage, r.stage === 'held' ? 'good' : '')), h('p', { class: 'muted' }, `${r.steps.length} stretches · ${mmss(r.seconds)}`), h('button', { class: 'primary big', onclick: () => begin(r, state) }, 'Start'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${r.name}?`)) { await api(`/routines/${r.id}`, 'DELETE'); await state.show() } }) }, 'Remove'))), sheet('', h('p', { class: 'muted' }, 'Ease into each one. Stop if something hurts.'))]
  } },
  make: { label: 'Make', icon: '➕', async render(state) {
    const d = await api('/home')
    const box = h('div', {})
    box.append(form([field('Name', input('name', { required: true })), field('Seconds each', input('seconds', { type: 'number', value: 30, min: 10, max: 120 })), h('fieldset', {}, h('legend', {}, 'Stretches'), d.stretches.map((s) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name: 'step', value: s }), s)))], 'Save routine', async (v) => { await api('/routines', 'POST', { name: v.name, seconds: v.seconds, steps: [...box.querySelectorAll('input[name=step]:checked')].map((x) => x.value) }); await state.show('stretch') }))
    return [sheet('Your own routine', box)]
  } },
  log: { label: 'Mornings', icon: '📅', async render() {
    const d = await api('/home')
    return [h('div', { class: 'stats' }, stat('In a row', d.streak), stat('Days this month', d.month.filter((x) => x.held).length), stat('Stiffness eased', d.eased === null ? '-' : d.eased)), sheet('Last four weeks', h('div', { class: 'dots' }, d.month.map((x) => h('span', { class: x.held ? 'on' : '', title: x.date, 'aria-label': `${x.date} ${x.held ? 'stretched' : 'no'}` }))))]
  } },
}

phone({ root: $('#root'), appName: 'Sunrise Stretch', tabs }).show()
