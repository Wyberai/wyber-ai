import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet, ring } from '/phone.js'

const tone = { introducing: '', practising: 'warn', solid: 'good' }
const paws = () => h('div', { class: 'paws' }, Array.from({ length: 6 }, (_, i) => h('span', { style: `--i:${i}` }, '🐾')))
const say = { up: 'On to the next step!', solid: 'Solid. Well done, both of you.', back: 'Back a step for now. That is normal.' }

const tabs = {
  train: { label: 'Train', icon: '🐶', async render(state) {
    const d = await api('/kennel')
    const dog = d.dogs.find((x) => x.id === state.dog) ?? d.dogs[0]
    if (!dog) return [paws(), sheet('', h('p', {}, 'Add your dog on the Dogs tab.'))]
    const score = (s, wins) => guard(async () => { const r = await send(`/skills/${s.id}/session`, 'POST', { wins }); state.news = say[r.moved] ?? ''; await state.show() })
    return [paws(), h('p', { class: 'muted' }, `${d.streak} day streak`), state.news && h('p', { class: 'news' }, state.news), d.dogs.length > 1 && h('div', { class: 'row' }, d.dogs.map((x) => h('button', { class: x.id === dog.id ? 'primary' : '', onclick: () => { state.dog = x.id; state.news = ''; state.show() } }, x.name))), ...dog.skills.map((s) => sheet('', h('div', { class: 'row between' }, h('h2', {}, s.name), badge(s.stage, tone[s.stage])), h('p', {}, `Step ${s.step + 1} of ${s.steps.length}: ${s.steps[s.step]}`), h('p', { class: 'muted' }, 'Ten tries. How many did they get?'), h('div', { class: 'scores' }, Array.from({ length: 11 }, (_, n) => h('button', { onclick: score(s, n) }, String(n)))), s.log.length > 0 && h('p', { class: 'muted' }, 'Recent: ' + s.log.slice(0, 5).map((x) => x.wins).join(', ')))), !dog.skills.length && sheet('', h('p', {}, `Pick a first skill for ${dog.name} on the Dogs tab.`))]
  } },
  dogs: { label: 'Dogs', icon: '🦴', async render(state) {
    const d = await api('/kennel')
    return [...d.dogs.map((x) => { const pick = select('name', [...d.library.map((n) => [n, n]), ['', 'My own…']], d.library[0]); return sheet(x.name, h('p', { class: 'muted' }, [x.born && `born ${x.born}`, x.treats && `loves ${x.treats}`].filter(Boolean).join(' · ')), ring(x.skills.filter((s) => s.stage === 'solid').length, x.skills.length, 'solid'), x.skills.map((s) => h('div', { class: 'row between' }, h('span', {}, s.name), h('button', { class: 'ghost', 'aria-label': `Drop ${s.name}`, onclick: guard(async () => { if (confirm(`Drop ${s.name}?`)) { await api(`/skills/${s.id}`, 'DELETE'); await state.show() } }) }, '✕'))), form([field('New skill', pick), field('Or name your own', input('own')), field('Your steps, one a line', h('textarea', { name: 'steps', rows: 3 }))], 'Start skill', async (v) => { await api(`/dogs/${x.id}/skills`, 'POST', { name: v.name || v.own, steps: v.steps }); await state.show() })) }), sheet('Add a dog', form([field('Name', input('name', { required: true })), field('Born', input('born', { type: 'date' })), field('Favourite treat', input('treats'))], 'Add dog', async (v) => { await api('/dogs', 'POST', v); await state.show() }))]
  } },
}

phone({ root: $('#root'), appName: 'Dogtrain Steps', tabs }).show()
