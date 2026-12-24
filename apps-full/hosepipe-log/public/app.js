import { $, h, api, field, input, select, form } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const hose = () => h('div', { class: 'spray' }, h('b', {}, '🌻'), Array.from({ length: 10 }, (_, i) => h('i', { style: `--i:${i}` })))

const tabs = {
  jobs: { label: 'Jobs', icon: '🌿', async render(state) {
    const d = await api('/garden')
    const set = (j, s) => guard(async () => { await send(`/jobs/${j.id}/state`, 'POST', { state: s }); await state.show() })
    const due = d.jobs.filter((j) => j.now)
    return [hose(), h('h2', {}, `${MONTHS[d.month - 1]}: ${due.filter((j) => j.stage !== 'done').length} to do`), ...due.map((j) => sheet('', h('div', { class: 'row between' }, h('strong', {}, j.title), badge(j.stage, j.stage === 'done' ? 'good' : j.stage === 'started' ? 'warn' : '')), h('p', { class: 'muted' }, [j.bed_name, j.last && j.stage !== 'done' && 'last month for this', j.who].filter(Boolean).join(' · ')), h('div', { class: 'row' }, j.stage === 'planned' && h('button', { onclick: set(j, 'started') }, 'Started'), j.stage !== 'done' ? h('button', { class: 'primary', onclick: set(j, 'done') }, 'Done') : h('button', { class: 'ghost', onclick: set(j, 'planned') }, 'Undo'))))]
  } },
  water: { label: 'Water', icon: '💧', async render(state) {
    const d = await api('/garden')
    const post = (path, body = {}) => guard(async () => { await send(path, 'POST', body); await state.show() })
    return [hose(), d.beds.length > 0 && h('button', { onclick: post('/rain') }, 'It rained today'), ...d.beds.map((b) => sheet('', h('div', { class: 'row between' }, h('strong', {}, b.name), badge(b.thirsty ? 'thirsty' : 'fine', b.thirsty ? 'warn' : 'good')), h('p', { class: 'muted' }, `every ${b.days} days · ${b.since === null ? 'never logged' : b.since === 0 ? 'watered today' : `${b.since} days ago`}${b.rain ? ' (rain)' : ''}`), h('div', { class: 'drops' }, b.week.map((w) => h('span', { class: w.wet, title: `${w.date} ${w.wet || 'dry'}`, 'aria-label': `${w.date} ${w.wet || 'dry'}` }))), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post(`/beds/${b.id}/water`) }, 'Watered'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${b.name}?`)) { await api(`/beds/${b.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))), sheet('Add a bed or pot', form([field('Name', input('name', { required: true })), field('Water every (days)', input('days', { type: 'number', value: 3, min: 1 }))], 'Add', async (v) => { await api('/beds', 'POST', v); await state.show() }))]
  } },
  year: { label: 'Year', icon: '📅', async render(state) {
    const d = await api('/garden')
    const box = h('div', {})
    box.append(form([field('Job', input('title', { required: true })), field('Bed (optional)', select('bed', [['', 'Anywhere'], ...d.beds.map((b) => [b.id, b.name])], '')), h('fieldset', {}, h('legend', {}, 'Months'), MONTHS.map((m, i) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', name: 'month', value: i + 1 }), m)))], 'Add job', async (v) => { await api('/jobs', 'POST', { title: v.title, bed: v.bed, months: [...box.querySelectorAll('input[name=month]:checked')].map((x) => Number(x.value)) }); await state.show() }))
    return [sheet('A yearly job', box), ...MONTHS.map((m, i) => { const list = d.jobs.filter((j) => j.months.includes(i + 1)); return list.length > 0 && sheet(i + 1 === d.month ? `${m} (now)` : m, list.map((j) => h('div', { class: 'row between' }, j.title, h('button', { class: 'ghost', 'aria-label': `Remove ${j.title}`, onclick: guard(async () => { if (confirm(`Remove ${j.title} from every month?`)) { await api(`/jobs/${j.id}`, 'DELETE'); await state.show() } }) }, '✕')))) })]
  } },
}

phone({ root: $('#root'), appName: 'Hosepipe Log', tabs }).show()
