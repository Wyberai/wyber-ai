import { h, api, $, dialog, field, input, select, form } from '/kit.js'
import { guard, head, table, tr, badge, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { racked: '', running: 'good', servicing: 'warn', retired: 'bad' }
const num = (n) => n.toLocaleString()

const meter = (m) => h('div', { class: 'meter' + (m.due ? ' due' : '') }, h('i', { style: `width:${Math.min(100, m.since / m.every * 100)}%` }), h('span', {}, m.due ? `service overdue by ${num(-m.toService)}` : `${num(m.toService)} shots to service`))

function openTool(state, code) {
  return guard(async () => {
    const m = await api('/moulds/' + code)
    const d = await api('/floor')
    const post = async (what, body) => { await api(`/moulds/${m.code}/${what}`, 'POST', body); x.close(); await state.show() }
    const say = (label, button, what) => form([field(label, input('what', { required: true }))], button, (v) => post(what, v))
    const x = dialog(`${m.code} · ${m.part}`, h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(m.stage, tone[m.stage]), h('span', {}, `${m.customer} · ${m.cavities} cavity · ${m.tonnage} t · rack ${m.rack}`)), h('p', {}, `${num(m.shots)} shots, ${m.lifeUsed}% of expected life`), meter(m),
      m.stage === 'racked' && h('div', { class: 'row' }, select('press', d.presses.map((p) => [p.name, `${p.name} (${p.tonnage} t)`]), d.presses.find((p) => p.tonnage >= m.tonnage)?.name), h('button', { class: 'primary', onclick: guard(() => post('mount', { press: $('select[name=press]').value })) }, 'Mount')),
      m.stage === 'racked' && say('Send for service: what for', 'To toolroom', 'service'),
      m.stage === 'running' && form([h('div', { class: 'row' }, field('Shots this run', input('shots', { type: 'number', required: true, min: 1 })), field('Scrap parts', input('scrap', { type: 'number', value: 0 })))], 'Record run', (v) => post('run', { shots: Number(v.shots), scrap: Number(v.scrap) })),
      m.stage === 'running' && form([h('div', { class: 'row' }, field('Condition or fault', input('what', { required: true })), field('Then', select('to', [['rack', 'Back to rack'], ['service', 'To toolroom']], 'rack')))], 'Take off press', (v) => post('pull', v)),
      m.stage === 'servicing' && say('Work done', 'Serviced', 'serviced'),
      state.me.role === 'owner' && ['racked', 'servicing'].includes(m.stage) && say('Retire: why', 'Retire tool', 'retire'),
      h('h3', {}, 'History'), h('ul', {}, m.log.map((l) => h('li', {}, `${l.date} ${l.kind}: ${l.what} (${num(l.shots)} shots, ${l.who})`)))))
  })
}

const screens = {
  floor: { label: 'Shop floor', async render(state) {
    const d = await api('/floor')
    const due = d.moulds.filter((m) => m.due && m.stage !== 'retired')
    return [head('Shop floor'), due.length > 0 && h('div', { class: 'card alarm' }, h('b', {}, 'Service due: '), due.map((m) => h('button', { onclick: openTool(state, m.code) }, m.code))), h('div', { class: 'presses' }, d.presses.map((p) => { const m = d.moulds.find((x) => x.press === p.name); return h('div', { class: 'press' + (m ? ' on' : '') }, h('b', {}, p.name), h('small', {}, p.tonnage + ' t'), h('div', { class: 'platen' }, m ? h('button', { onclick: openTool(state, m.code) }, m.code) : 'idle'), m && meter(m)) })),
      h('h2', {}, 'Tools'), table(['Code', 'Part', 'Customer', 'Where', 'Shots', 'Service', 'Scrap'], d.moulds.map((m) => tr([m.code, m.part, m.customer, m.stage === 'racked' ? 'rack ' + m.rack : badge(m.press ?? m.stage, tone[m.stage]), num(m.shots), m.due ? badge('due', 'bad') : num(m.toService), (d.scrap.find((s) => s.code === m.code)?.rate ?? 0) + '%'], openTool(state, m.code))), 'No tools yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: state.data.shop, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }), h('h3', {}, 'Add a tool'), form([h('div', { class: 'row' }, field('Code', input('code', { required: true })), field('Part', input('part', { required: true })), field('Customer', input('customer', { required: true }))), h('div', { class: 'row' }, field('Cavities', input('cavities', { type: 'number', value: 4 })), field('Tonnage', input('tonnage', { type: 'number', value: 80 })), field('Rack', input('rack', { value: 'A1' }))), h('div', { class: 'row' }, field('Service every, shots', input('every', { type: 'number', value: 50000 })), field('Life, shots', input('life', { type: 'number', value: 1000000 })), field('Shots so far', input('shots', { type: 'number', value: 0 })))], 'Add tool', async (v) => { await api('/moulds', 'POST', Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['code', 'part', 'customer', 'rack'].includes(k) ? x : Number(x)]))); await state.show() }), h('h3', {}, 'Add a press'), form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Tonnage', input('tonnage', { type: 'number', required: true })))], 'Add press', async (v) => { await api('/presses', 'POST', { name: v.name, tonnage: Number(v.tonnage) }); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Mouldshop', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => app.show())()
