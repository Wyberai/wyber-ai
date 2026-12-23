import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', 'few left': 'warn', allocated: 'bad' }
const hiveArt = () => h('div', { class: 'buzz' }, h('span', {}, '🍯'), h('i', {}, '🐝'), h('i', {}, '🐝'), h('i', {}, '🐝'))
const kg = (g) => `${(g / 1000).toFixed(1)} kg`
const entries = (d) => d.map((n) => h('small', {}, `${n.date} · ${n.kind}${n.grams ? ` ${kg(n.grams)}` : ''}: ${n.note}`))

async function hivesPage() {
  const d = await api('/public/hives')
  const adopt = (x) => () => { const box = dialog(`Adopt ${x.name}`, form([field('Shares', input('shares', { type: 'number', value: 1, min: 1, max: Math.min(4, x.left) })), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })))], 'Adopt', async (v) => { const r = await api('/public/adopt', 'POST', { ...v, hive: x.id, shares: Number(v.shares) }); box.close(); location.search = '?share=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, hiveArt(), h('h1', {}, d.apiary), h('p', {}, `Adopt a hive, get the harvest. The keeper takes ${d.keeperPercent}%, the rest is split in ${d.jarGrams} g jars. Harvests vary with the weather.`), h('div', { class: 'hives' }, d.hives.map((x) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, x.name), badge(x.stage, tone[x.stage])), h('small', {}, `${x.apiary} · ${x.season}`), h('b', {}, `${money(x.price, d.currency)} a share`), h('small', {}, `${x.left} of ${x.shares} left`), h('button', { class: 'primary', disabled: !x.left, onclick: adopt(x) }, 'Adopt'))), !d.hives.length && h('p', {}, 'Next season’s hives will be listed soon.'))))
}
async function sharePage(token) {
  const d = await api('/public/share/' + token)
  swap(root, h('div', { class: 'page stack' }, hiveArt(), h('div', { class: 'card stack' }, h('p', {}, d.apiary), h('h1', {}, `Hive ${d.hive}`), h('b', {}, `${d.ref}: ${d.shares} of ${d.of} shares, ${d.season}`), h('p', {}, `${money(d.paid, d.currency)} of ${money(d.total, d.currency)} paid`), d.state === 'removed' && badge('share released', 'bad'), h('p', {}, `Harvest so far ${kg(d.grams)}`), d.allocated && h('h2', {}, `${d.jars} jars are yours, ${d.jars - d.collected} to collect`)), h('div', { class: 'card stack' }, h('h2', {}, 'Hive diary'), entries(d.diary), !d.diary.length && h('small', {}, 'The first visit is still to come.'))))
}

const screens = {
  apiary: { label: 'Apiary', async render(state) {
    const d = await api('/apiary')
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    const owner = state.me.role === 'owner'
    const note = (x) => () => { const box = dialog(`${x.name} diary`, form([field('Kind', select('kind', [['visit', 'Visit'], ['harvest', 'Harvest']], 'visit')), field('Note', input('note', { required: true })), field('Honey taken, grams', input('grams', { type: 'number', value: 0 })), h('label', { class: 'row' }, input('private', { type: 'checkbox' }), 'Keep this visit private')], 'Record', async (v) => { await post(`/hives/${x.id}/note`, { ...v, grams: Number(v.grams), private: !!v.private }); box.close() })) }
    const collect = (m) => () => { const box = dialog(`${m.name} collects`, form([field('Jars taken', input('jars', { type: 'number', value: m.jars - m.collected }))], 'Record', async (v) => { await post(`/members/${m.id}/collected`, { jars: Number(v.jars) }); box.close() })) }
    return [head('Apiary', h('a', { href: '/?hives', target: '_blank' }, 'Public page')), d.hives.map((x) => h('section', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, `${x.name} ${x.season}`), badge(x.stage, tone[x.stage]), stat('Harvest', kg(x.grams)), stat('Jars a share', x.split.per)), h('div', { class: 'row' }, h('button', { onclick: note(x) }, 'Diary entry'), owner && !x.closed && h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Share out ${x.split.per} jars a share? This closes the season.`)) { const r = await post(`/hives/${x.id}/allocate`); toast(`${r.spare} jars spare`) } }) }, 'Share out')), entries(x.diary), table(['Ref', 'Name', 'Shares', 'Paid', 'Jars', 'Collected', ''], x.members.map((m) => tr([m.ref, m.name, m.shares, money(m.paid, d.currency), m.jars, m.collected, h('div', { class: 'row' }, m.paid < m.total && h('button', { onclick: guard(() => post(`/members/${m.id}/paid`)) }, `Take ${money(m.total - m.paid, d.currency)}`), m.jars > m.collected && h('button', { class: 'primary', onclick: collect(m) }, 'Collect'), owner && !x.closed && m.paid < m.total && h('button', { onclick: guard(() => post(`/members/${m.id}/remove`)) }, 'Release'))])), 'No shares taken.')))]
  } },
  add: { label: 'New hive', owner: true, async render(state) {
    return [head('New hive'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Hive name', input('name', { required: true })), field('Apiary site', input('apiary', { required: true })), field('Season', input('season', { type: 'number', value: new Date().getFullYear() }))), h('div', { class: 'row' }, field('Shares', input('shares', { type: 'number', value: 8 })), field('Price a share', input('price', { type: 'number', step: '0.01', required: true })))], 'List hive', async (v) => { await api('/hives', 'POST', { ...v, season: Number(v.season), shares: Number(v.shares), price: toCents(v.price) }); state.view = 'apiary'; await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Apiary'), form([field('Name', input('apiary', { value: s.apiary, required: true })), h('div', { class: 'row' }, field('Jar size, grams', input('jarGrams', { type: 'number', value: s.jarGrams })), field('Keeper’s part %', input('keeperPercent', { type: 'number', value: s.keeperPercent })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Honey Shares', screens, load: async () => { const s = await api('/settings'); return { title: s.apiary, ...s } } })
guard(() => (q.has('hives') ? hivesPage() : q.has('share') ? sharePage(q.get('share')) : app.show()))()
