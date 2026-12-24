import { $, h, api, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, badge, downloadCsv } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const tone = { 'not in': '', 'in club': 'warn', 'on way': 'bad', collected: 'good' }
const kites = () => h('div', { class: 'sky' }, h('span', {}, '🪁'), h('span', {}, '🎈'))

async function familyPage(token, given) {
  const d = given ?? await api('/public/family/' + token)
  const words = { 'not in': 'Not signed in today.', 'in club': 'Safe in the club.', 'on way': `We know you are about ${d.eta} away.`, collected: `Collected by ${d.by}.` }
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.club)), h('main', { class: 'stack' }, kites(), sheet(d.name, h('p', { class: 'say' }, words[d.stage]), ['in club', 'on way'].includes(d.stage) && h('div', { class: 'row' }, [5, 15, 30].map((m) => h('button', { onclick: guard(async () => familyPage(token, await api(`/public/family/${token}/coming`, 'POST', { minutes: m }))) }, `On my way, ${m} min`))), h('button', { class: 'ghost', onclick: guard(() => familyPage(token)) }, 'Refresh')))))
}

const tabs = {
  door: { label: 'Door', icon: '🚪', async render(state) {
    const d = await api('/club')
    const hand = (c, override) => () => { const x = dialog(`${override ? 'Release' : 'Hand over'} ${c.name}`, c.people.length ? form([field('Who is here', select('person', c.people.map((p) => [p.id, `${p.name} (${p.relation})`]), c.people[0].id)), override ? field('Why without the word', input('why', { required: true })) : field('Pickup word', input('word', { required: true, autocomplete: 'off' }))], override ? 'Release' : 'Hand over', async (v) => { await api(`/children/${c.id}/${override ? 'release' : 'collect'}`, 'POST', v); x.close(); await state.show() }) : h('p', {}, 'Nobody is named to collect. Add someone on the Children tab.')) }
    const order = { 'on way': 0, 'in club': 1, 'not in': 2, collected: 3 }
    return [kites(), h('p', { class: 'muted' }, `${d.children.filter((c) => ['in club', 'on way'].includes(c.stage)).length} in the club`), ...[...d.children].sort((a, b) => order[a.stage] - order[b.stage]).map((c) => sheet('', h('div', { class: 'row between' }, h('h2', {}, c.name), badge(c.stage === 'on way' ? `on way ${c.eta}` : c.stage, tone[c.stage])), c.care && h('p', { class: 'error' }, c.care), c.by && h('p', { class: 'muted' }, `With ${c.by}, handed over by ${c.staff}`), h('div', { class: 'row' }, c.stage === 'not in' && h('button', { class: 'primary', onclick: guard(async () => { await api(`/children/${c.id}/in`, 'POST', {}); await state.show() }) }, 'Sign in'), ['in club', 'on way'].includes(c.stage) && h('button', { class: 'primary', onclick: hand(c, false) }, 'Collect'), ['in club', 'on way'].includes(c.stage) && state.me.role === 'owner' && h('button', { class: 'ghost', onclick: hand(c, true) }, 'No word')))), !d.children.length && sheet('', h('p', {}, 'Add children on the Children tab.'))]
  } },
  kids: { label: 'Children', icon: '🧒', async render(state) {
    const d = await api('/club')
    const collector = (c) => () => { const x = dialog(`Who may collect ${c.name}`, form([field('Name', input('name', { required: true })), field('Relation', input('relation', { required: true, value: 'Parent' })), field('Phone', input('phone'))], 'Add', async (v) => { await api(`/children/${c.id}/people`, 'POST', v); x.close(); await state.show() })) }
    return [...d.children.map((c) => sheet(c.name, c.people.map((p) => h('div', { class: 'row between' }, h('span', {}, `${p.name} · ${p.relation} · ${p.phone}`), h('button', { class: 'ghost', 'aria-label': `Remove ${p.name}`, onclick: guard(async () => { await api(`/people_/${p.id}`, 'DELETE'); await state.show() }) }, '✕'))), h('div', { class: 'row' }, h('button', { onclick: collector(c) }, 'Add collector'), state.me.role === 'owner' && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${c.name}?`)) { await api(`/children/${c.id}`, 'DELETE'); await state.show() } }) }, 'Remove child')), h('a', { href: `/?family=${c.token}`, target: '_blank' }, 'Family link'))), sheet('Add a child', form([field('Name', input('name', { required: true })), field('Pickup word agreed with the family', input('word', { required: true, autocomplete: 'off' })), field('Care note', input('care', { placeholder: 'Nut allergy' }))], 'Add child', async (v) => { await api('/children', 'POST', v); await state.show() })), state.me.role === 'owner' && h('button', { onclick: guard(async () => downloadCsv('attendance.csv', (await api('/export')).rows)) }, 'Download the register')]
  } },
}

const token = new URLSearchParams(location.search).get('family')
if (token) guard(() => familyPage(token))()
else phone({ root, appName: 'Dropzone Kids', tabs }).show()
