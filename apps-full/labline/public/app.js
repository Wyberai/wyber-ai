import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const limits = (t) => (t.low != null && t.high != null ? `${t.low}–${t.high}` : t.high != null ? `≤ ${t.high}` : t.low != null ? `≥ ${t.low}` : '—')
const mark = (v) => v && badge(v, v === 'pass' ? 'good' : 'bad')

async function open(state, n) {
  const s = await api('/samples/' + n)
  const boss = state.me.role === 'owner'
  const again = async () => { d.close(); await state.show(); await open(state, n) }
  const d = dialog(s.ref, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(s.stage, s.stage === 'reported' ? 'good' : 'warn'), h('span', {}, `${s.client} · ${s.description}`)), h('p', { class: 'muted' }, `Stored in ${s.location} · due ${s.due}`),
    s.items.map((t) => h('div', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, t.name), h('small', {}, `limit ${limits(t)} ${t.unit}`), mark(t.verdict), t.reviewer ? badge('checked by ' + t.reviewer, 'good') : t.result != null && badge('by ' + t.analyst + ', unchecked', 'warn')),
      s.stage === 'reported' ? h('p', {}, `${t.result} ${t.unit}`) : form([h('div', { class: 'row' }, field('Result', input('result', { type: 'number', step: 'any', value: t.result ?? '', required: true })), t.result != null && field('Reason for change', input('note')))], t.result != null ? 'Change' : 'Enter', async (v) => { await api(`/tests/${t.id}/result`, 'POST', v); await again() }),
      t.result != null && !t.reviewer && h('button', { onclick: guard(async () => { await api(`/tests/${t.id}/check`, 'POST', {}); await again() }) }, 'Check this result'))),
    s.stage !== 'reported' && form([field('Move to', input('location', { required: true }))], 'Move sample', async (v) => { await api(`/samples/${n}/move`, 'POST', v); await again() }),
    s.stage === 'reported' ? h('a', { href: '/?certificate=' + s.seal, target: '_blank' }, 'View certificate') : boss && h('button', { class: 'primary', onclick: guard(async () => { await api(`/samples/${n}/issue`, 'POST', {}); toast('Certificate issued'); await again() }) }, 'Issue certificate'),
    h('h3', {}, 'Chain of custody'), h('ol', { class: 'chain' }, s.custody.map((c) => h('li', {}, c.what, h('small', { class: 'muted' }, ` — ${c.who}, ${when(c.at)}`))))))
}

const screens = {
  bench: { label: 'Bench', async render(state) {
    const [rows, methods] = await Promise.all([api('/samples'), api('/methods')])
    const book = () => { const d = dialog('Book in a sample', form([field('Client', input('client', { required: true })), field('Client email', input('email', { type: 'email', required: true })), field('What it is', input('description', { required: true })), field('Stored in', input('location', { value: 'Fridge 1', required: true })), h('fieldset', {}, h('legend', {}, 'Tests'), methods.map((m) => h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'm_' + m.code }), `${m.name} (${m.days}d)`)))], 'Book in', async (v) => { const r = await api('/samples', 'POST', { ...v, methods: methods.filter((m) => v['m_' + m.code] && v['m_' + m.code] !== 'false').map((m) => m.code) }); toast(r.ref); d.close(); await state.show() })) }
    return [head('Bench', h('button', { class: 'primary', onclick: book }, 'Book in')), h('div', { class: 'rack' }, rows.map((s) => h('button', { class: 'tube ' + s.stage + (s.failed ? ' failed' : ''), style: `--fill:${s.stage === 'reported' ? 100 : s.tests ? 15 + s.checked / s.tests * 70 : 15}%`, onclick: guard(() => open(state, s.n)) }, h('span', { class: 'glass' }, h('i')), h('b', {}, s.ref), h('small', {}, s.client), h('small', {}, `${s.entered}/${s.tests} in · ${s.checked} checked`), h('span', { class: 'row' }, s.late && badge('late', 'bad'), s.failed > 0 && badge(s.failed + ' out of spec', 'bad'), s.stage === 'reported' && badge('reported', 'good'))))), !rows.length && h('p', { class: 'muted' }, 'Book in your first sample.')]
  } },
  methods: { label: 'Tests', async render(state) {
    const rows = await api('/methods')
    return [head('Tests'), table(['Code', 'Name', 'Unit', 'Limits', 'Days'], rows.map((m) => tr([m.code, m.name, m.unit, limits(m), m.days])), ''), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Code', input('code', { required: true })), field('Name', input('name', { required: true })), field('Unit', input('unit', { required: true })), field('Lower limit', input('low', { type: 'number', step: 'any' })), field('Upper limit', input('high', { type: 'number', step: 'any' })), field('Days', input('days', { type: 'number', value: 3 })))], 'Add test', async (v) => { await api('/methods', 'POST', { ...v, days: Number(v.days) }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Laboratory'), form([field('Name', input('lab', { value: state.data.lab, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function certificate(seal) {
  const c = await api('/public/certificate/' + seal)
  swap(root, h('div', { class: 'page cert card stack' }, h('h1', {}, c.lab), h('h2', {}, 'Certificate of analysis ' + c.ref), h('p', {}, `${c.client} · ${c.description}`), h('p', {}, `Received ${c.received} · reported ${c.reported}`),
    table(['Test', 'Result', 'Limit', 'Outcome', 'Analyst', 'Checked'], c.tests.map((t) => tr([t.name, `${t.result} ${t.unit}`, limits(t), mark(t.verdict), t.analyst, t.reviewer])), ''),
    h('p', {}, c.intact ? badge('Seal intact', 'good') : badge('This record has been altered', 'bad'), h('code', {}, ' ' + c.seal)), h('button', { onclick: () => print() }, 'Print')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Labline', screens, load: async () => { const s = await api('/settings'); return { title: s.lab, ...s } } })
guard(() => (q.has('certificate') ? certificate(q.get('certificate')) : app.show()))()
