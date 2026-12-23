import { $, h, api, dialog, field, input, form, toast } from '/kit.js'
import { guard, stat, bars } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

let tick
const grove = (list) => h('div', { class: 'grove' }, list.map((t, i) => h('span', { class: t.state, style: `--i:${i}`, title: `${t.title} (${t.minutes} min)` }, t.state === 'finished' ? '🌲' : '🥀')), !list.length && h('p', {}, 'Your first tree is one block away.'))

const tabs = {
  grow: { label: 'Grow', icon: '🌱', async render(state) {
    const d = await api('/focus')
    clearInterval(tick)
    const running = d.blocks.find((b) => b.state === 'focusing')
    const post = (b, a) => guard(async () => { await send(`/blocks/${b.id}/${a}`, 'POST', {}); await state.show() })
    if (running) {
      const offset = d.now - Date.now(), total = running.minutes * 60
      const clock = h('strong', { class: 'clock' }, ''), tree = h('div', { class: 'growing' }, '🌲'), done = h('button', { class: 'primary', onclick: post(running, 'finish') }, 'Finish and plant it')
      const draw = () => { const gone = Math.min(total, Math.floor((Date.now() + offset - running.started) / 1000)); const left = total - gone; clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; tree.style.setProperty('--g', 0.25 + (0.75 * gone) / total); done.disabled = left > 0 }
      draw(); tick = setInterval(() => clock.isConnected && draw(), 500)
      return [sheet('', h('h1', {}, running.title), tree, clock, done, h('div', { class: 'row' }, h('button', { onclick: () => { const x = dialog('What pulled you away?', form([field('In a word', input('what', { required: true }))], 'Note it', async (v) => { await send(`/blocks/${running.id}/pull`, 'POST', v); x.close(); toast('Noted. Back to it.'); await state.show() })) } }, `Note a distraction (${running.pulls.length})`), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Give up? This tree will wither.')) await post(running, 'giveup')() }) }, 'Give up')))]
    }
    return [ring(d.forest.today, d.forest.goal, 'trees today'), ...d.blocks.map((b) => sheet('', h('div', { class: 'row between' }, h('strong', {}, b.title), h('span', { class: 'muted' }, `${b.minutes} min`)), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post(b, 'start') }, 'Start'), h('button', { class: 'ghost', onclick: guard(async () => { await api(`/blocks/${b.id}`, 'DELETE'); await state.show() }) }, 'Remove')))), sheet('Queue a block', form([field('What will you do?', input('title', { required: true })), field('Minutes', input('minutes', { type: 'number', value: 25, min: 5, max: 180 }))], 'Add', async (v) => { await api('/blocks', 'POST', { title: v.title, minutes: Number(v.minutes) }); await state.show() }))]
  } },
  forest: { label: 'Forest', icon: '🌲', async render(state) {
    const d = await api('/focus'), f = d.forest
    return [h('div', { class: 'stats' }, stat('Trees', f.trees), stat('Hours', Math.round(f.minutes / 6) / 10), stat('Days in a row', f.streak)), grove(f.grove), bars('Minutes a day', f.week.map((w) => ({ name: w.date.slice(5), value: w.minutes }))), f.bestHour !== null && sheet('', h('p', {}, `You focus most around ${f.bestHour}:00.`)), f.pulls.length > 0 && bars('What pulls you away', f.pulls), state.me.role === 'owner' && sheet('Daily goal', form([field('Trees a day', input('dailyGoal', { type: 'number', value: f.goal, min: 1 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Focusforest', tabs }).show()
