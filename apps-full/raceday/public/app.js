import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', closing: 'warn', closed: 'bad' }
const track = () => h('div', { class: 'track' }, ['🏃', '🏃‍♀️', '🏃‍♂️'].map((r, i) => h('span', { style: `--i:${i}` }, r)))
const resultsTable = (rows) => table(['Place', 'No.', 'Name', 'Club', 'Category', 'In category', 'Time'], rows.map((r) => tr([r.place, r.bib, r.name, r.club, r.category, r.categoryPlace, r.time])), '')

async function racesPage() {
  const d = await api('/public/races')
  const enter = (r) => () => { const x = dialog(r.name, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), h('div', { class: 'row' }, field('Year of birth', input('born', { type: 'number', required: true })), field('Category', select('sex', [['F', 'Female'], ['M', 'Male'], ['X', 'Non-binary']], 'F')), field('Club', input('club'))), field('Emergency contact, name and phone', input('contact', { required: true }))], r.full ? 'Join the waiting list' : `Enter, ${money(r.fee, d.currency)}`, async (v) => { const res = await api('/public/enter', 'POST', { ...v, born: Number(v.born), race: r.id }); x.close(); location.search = '?entry=' + res.token })) }
  swap(root, h('div', { class: 'page stack' }, track(), h('h1', {}, d.club), d.races.map((r, i) => h('article', { class: 'card stack race', style: `--i:${i}` }, h('div', { class: 'row' }, h('span', { class: 'km' }, `${r.km}k`), h('div', {}, h('h2', {}, r.name), h('small', {}, `${r.date}, ${r.start} · age ${r.min_age}+`)), badge(r.stage, tone[r.stage])), r.results.length ? resultsTable(r.results) : h('div', { class: 'row' }, h('b', {}, money(r.fee, d.currency)), h('small', {}, r.full ? 'Full' : `${r.left} places · closes ${r.closes}`), (r.stage !== 'closed' || r.full) && h('button', { class: 'primary', onclick: enter(r) }, r.full ? 'Waiting list' : 'Enter')))), !d.races.length && h('p', {}, 'No races listed yet.')))
}
async function entryPage(token, given) {
  const e = given ?? await api('/public/entry/' + token)
  swap(root, h('div', { class: 'page stack' }, h('div', { class: 'bib' }, h('small', {}, e.club), h('b', {}, e.bib ?? 'wait'), h('span', {}, e.name)), h('div', { class: 'card stack' }, h('h2', {}, `${e.race}, ${e.date} ${e.start}`), h('p', {}, `${e.category} · ${money(e.price, e.currency)} ${e.paid ? 'paid' : 'to pay'}`), badge(e.state, e.state === 'entered' ? 'good' : 'warn'), e.result && h('p', {}, `Finished ${e.result.time}, ${e.result.place} overall, ${e.result.categoryPlace} in category`), e.canWithdraw && h('button', { onclick: guard(async () => { if (confirm('Withdraw from the race?')) await entryPage(token, await api(`/public/entry/${token}/withdraw`, 'POST', {})) }) }, 'Withdraw'))))
}

const screens = {
  day: { label: 'Race desk', async render(state) {
    const d = await api('/office')
    const r = d.races.find((x) => x.id === state.race) ?? d.races[0]
    const pick = select('race', d.races.map((x) => [x.id, `${x.date} ${x.name}`]), r?.id)
    pick.addEventListener('change', async () => { state.race = pick.value; await state.show() })
    const post = (path, body = {}) => guard(async () => { await api(path, 'POST', body); await state.show() })
    if (!r) return [head('Race desk'), h('p', { class: 'muted' }, 'Add a race under Races.')]
    return [head('Race desk', pick, h('a', { href: '/?races', target: '_blank' }, 'Entry page')), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Number', input('bib', { type: 'number', required: true })), field('Finish time', input('time', { required: true, placeholder: '42:10' })))], 'Record finish', async (v) => { await api(`/races/${r.id}/finish`, 'POST', { bib: Number(v.bib), time: v.time }); await state.show() })), table(['No.', 'Runner', 'Category', 'Emergency contact', 'Fee', 'Check in'], r.entries.map((e) => tr([e.bib ?? badge('waiting', 'warn'), `${e.name}, ${e.email}`, e.category, e.contact, e.paid ? badge('paid', 'good') : h('button', { onclick: post(`/entries/${e.id}/paid`) }, `Take ${money(e.price, d.currency)}`), e.checked ? badge('here', 'good') : e.state === 'entered' && e.paid ? h('button', { class: 'primary', onclick: post(`/entries/${e.id}/check`) }, 'Check in') : ''])), 'No entries yet.'), r.results.length > 0 && h('h2', {}, 'Results'), r.results.length > 0 && resultsTable(r.results)]
  } },
  races: { label: 'Races', owner: true, async render(state) {
    const d = await api('/office')
    return [head('Races'), table(['Race', 'Date', 'Entered', 'Waiting', 'Status'], d.races.map((r) => tr([r.name, r.date, `${r.entered} of ${r.places}`, r.waiting, badge(r.stage, tone[r.stage])])), 'No races yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Race', input('name', { required: true })), field('Distance, km', input('km', { type: 'number', step: '0.1', value: 10 })), field('Places', input('places', { type: 'number', value: 200 }))), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', required: true })), field('Start', input('start', { type: 'time', value: '10:00' })), field('Entries close', input('closes', { type: 'date', required: true }))), h('div', { class: 'row' }, field('Early price', input('early', { type: 'number', step: '0.01', value: 12 })), field('Early until', input('early_until', { type: 'date', required: true })), field('Price after', input('price', { type: 'number', step: '0.01', value: 16 })), field('Minimum age', input('min_age', { type: 'number', value: 15 })))], 'Add race', async (v) => { await api('/races', 'POST', { ...v, km: Number(v.km), places: Number(v.places), early: toCents(v.early), price: toCents(v.price), min_age: Number(v.min_age) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: s.club, required: true })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Raceday', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => (q.has('races') ? racesPage() : q.has('entry') ? entryPage(q.get('entry')) : app.show()))()
