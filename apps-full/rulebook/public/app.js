import { $, h, api, toast, dialog, field, input, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, when, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let current = null
const tone = { drafting: '', approval: 'warn', published: 'good', 'due review': 'bad' }

async function policyScreen(state) {
  const p = await api('/policies/' + current)
  const post = async (what, body = {}) => { const r = await api(`/policies/${p.id}/${what}`, 'POST', body); await state.show(); return r }
  const live = p.versions[0]
  return [head(p.title, h('button', { onclick: guard(async () => { current = null; await state.show() }) }, '‹ Policies')), h('div', { class: 'row' }, badge(p.status, tone[p.status]), h('span', {}, p.live ? `version ${p.live} · review by ${p.review}` : 'never published'), h('span', {}, p.team ? `for ${p.team}` : 'for everyone')),
    h('div', { class: 'split' }, h('div', { class: 'stack' }, p.stage === 'approval' ? [h('div', { class: 'leafpage' }, p.draft), form([field('What changed', input('change', { required: true }))], 'Approve and publish', (v) => post('publish', v))] : form([field('Wording', h('textarea', { name: 'body', class: 'leafpage', rows: 16 }, p.draft))], 'Save draft', (v) => post('revise', v)), p.stage === 'drafting' && h('button', { class: 'primary', onclick: guard(() => post('submit')) }, 'Send for approval'), p.status === 'due review' && state.me.role === 'owner' && h('button', { onclick: guard(() => post('reviewed')) }, 'Reviewed, no change')),
      h('aside', { class: 'stack' }, live && h('div', { class: 'card stack' }, h('b', {}, `${p.confirmed} of ${p.total} confirmed`), h('div', { class: 'meter' }, h('i', { style: `width:${p.total ? p.confirmed / p.total * 100 : 0}%` })), p.confirmed < p.total && h('button', { onclick: guard(async () => { const r = await post('remind'); toast(`Reminded ${r.reminded}`) }) }, 'Remind the rest'), h('button', { onclick: () => downloadCsv(`${p.title}-v${p.live}.csv`, [['name', 'team', 'confirmed'], ...p.readers.map((r) => [r.name, r.team, r.at ? new Date(r.at).toISOString() : ''])]) }, 'Record as CSV'), p.readers.map((r) => h('div', { class: 'row' }, h('span', {}, r.name), r.at ? badge(when(r.at), 'good') : badge('not yet', 'warn')))), h('div', { class: 'card stack' }, h('b', {}, 'History'), p.versions.map((v) => h('details', {}, h('summary', {}, `v${v.v} · ${v.date} · ${v.approved_by}`), h('p', {}, v.change), h('div', { class: 'old' }, v.body))))))]
}

const screens = {
  policies: { label: 'Policies', async render(state) {
    if (current) return policyScreen(state)
    const d = await api('/library')
    const add = () => { const x = dialog('New policy', form([field('Title', input('title', { required: true })), h('div', { class: 'row' }, field('Team (blank = everyone)', input('team')), field('Review every, months', input('months', { type: 'number', value: 12 }))), field('Wording', h('textarea', { name: 'body', rows: 10, required: true }))], 'Create draft', async (v) => { const r = await api('/policies', 'POST', { ...v, months: Number(v.months) }); x.close(); current = r.id; await state.show() })) }
    return [head('Policies', h('button', { class: 'primary', onclick: add }, 'New policy')), h('div', { class: 'binder' }, d.policies.map((p) => h('button', { class: 'spine ' + p.status.replace(' ', '-'), onclick: guard(async () => { current = p.id; await state.show() }) }, h('b', {}, p.title), h('small', {}, p.live ? `v${p.live} · ${p.confirmed}/${p.total} read` : 'draft'), badge(p.status, tone[p.status])))), !d.policies.length && h('p', { class: 'muted' }, 'Write your first policy.')]
  } },
  people: { label: 'People', async render(state) {
    const d = await api('/library')
    const boss = state.me.role === 'owner'
    return [head('People'), table(['Name', 'Team', 'Email', ''], d.people.map((s) => tr([s.name, s.team, s.email, h('div', { class: 'row' }, h('a', { href: '/?me=' + s.token, target: '_blank' }, 'Their page'), boss && h('button', { onclick: guard(async () => { if (!confirm(`${s.name} has left?`)) return; await api(`/team/${s.id}/leave`, 'POST', {}); await state.show() }) }, 'Left'))])), 'Nobody yet.'), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Team', input('team', { required: true })))], 'Add person', async (v) => { await api('/team', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: state.data.company, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  const unread = m.policies.filter((p) => !p.confirmedAt)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, m.company), h('h1', {}, m.name), h('p', {}, unread.length ? `${unread.length} to read` : 'You are up to date.'), m.policies.map((p) => h('details', { class: 'card', open: p.confirmedAt ? null : true }, h('summary', {}, `${p.title} · v${p.version} `, p.confirmedAt ? badge('confirmed', 'good') : badge('to read', 'warn')), h('small', {}, `${p.date} · ${p.change}`), h('div', { class: 'leafpage' }, p.body), !p.confirmedAt && form([field('Type your name to confirm you have read and understood this', input('typed', { required: true }))], 'Confirm', async (v) => mePage(token, await api('/public/me/' + token, 'POST', { policy: p.id, version: p.version, typed: v.typed })))))))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Rulebook', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
