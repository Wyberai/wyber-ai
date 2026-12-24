import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
let currency = 'USD'
const cash = (c) => money(c, currency)
const tone = { open: '', counted: 'warn', agreed: 'good', paid: 'good' }

const pie = (shares, total) => { let at = 0; const stops = shares.map((s, i) => { const a = at, b = (at += total ? s.amount / total * 100 : 0); return `hsl(${(i * 67 + 18) % 360} 70% 58%) ${a}% ${b}%` }); return h('div', { class: 'pie', style: `background:conic-gradient(${stops.join(',') || 'var(--line) 0 100%'})` }, h('b', {}, cash(total))) }

const screens = {
  tips: { label: 'Pools', async render(state) {
    const d = await api('/pools')
    const boss = state.me.role === 'owner'
    const post = async (path, body) => { await api(path, 'POST', body); await state.show() }
    return [head('Pools'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today, max: d.today })), field('Shift', input('label', { value: 'Dinner', required: true })))], 'Start a pool', (v) => post('/pools', v))),
      d.pools.map((p) => h('article', { class: 'card pool' }, pie(p.shares, p.total), h('div', { class: 'stack' }, h('div', { class: 'row' }, h('h2', {}, `${p.label} · ${p.date}`), badge(p.stage, tone[p.stage])),
        table(['Name', 'Role', 'Hours', 'Share', ''], p.shares.map((s) => tr([s.name, s.role, s.minutes / 60, cash(s.amount), s.query ? badge('“' + s.query + '”', 'bad') : s.agreed ? badge('agreed', 'good') : badge('waiting', '')])), 'No hours yet.'),
        p.stage !== 'paid' && h('div', { class: 'row' },
          h('button', { onclick: () => { const x = dialog('Count the tips', form([field('Cash counted', input('cash', { type: 'number', step: '0.01', value: p.cash / 100 })), field('Card tips', input('card', { type: 'number', step: '0.01', value: p.card / 100 }))], 'Save count', async (v) => { x.close(); await post(`/pools/${p.id}/count`, { cash: toCents(v.cash || 0), card: toCents(v.card || 0) }) })) } }, 'Count'),
          h('button', { onclick: () => { if (!d.staff.length) return toast('Add your team first', true); const x = dialog('Hours worked', form([field('Who', select('staffId', d.staff.map((s) => [s.id, `${s.name} · ${s.role}`]), d.staff[0].id)), field('Hours (0 removes)', input('hours', { type: 'number', step: '0.25', min: 0, max: 16, required: true }))], 'Save', async (v) => { x.close(); await post(`/pools/${p.id}/hours`, v) })) } }, 'Hours'),
          boss && p.stage !== 'open' && h('button', { class: 'primary', onclick: guard(async () => { let reason = ''; if (p.stage !== 'agreed') { reason = prompt('Not everyone has agreed. Why pay now?'); if (!reason) return } await post(`/pools/${p.id}/pay`, { reason }) }) }, 'Paid out'))))), !d.pools.length && h('p', { class: 'muted' }, 'Start tonight’s pool.')]
  } },
  team: { label: 'Team', async render(state) {
    const t = await api('/team')
    const boss = state.me.role === 'owner'
    return [head('Team'), table(['Name', 'Role', '', ''], t.staff.map((s) => tr([s.name, s.role, h('a', { href: '/?me=' + s.token, target: '_blank' }, 'Their page'), boss && h('button', { onclick: guard(async () => { await api('/team/' + s.id, 'POST', { active: !s.active }); await state.show() }) }, s.active ? 'Left' : 'Returned')])), 'Nobody yet.'),
      boss && h('div', { class: 'card stack' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Role', select('role', t.roles.map((r) => [r.name, `${r.name} (${r.points} points)`]), t.roles[0]?.name)))], 'Add person', async (v) => { await api('/team', 'POST', v); await state.show() }), h('h3', {}, 'Points per hour by role'), h('p', {}, t.roles.map((r) => `${r.name} ${r.points}`).join(' · ')), form([h('div', { class: 'row' }, field('Role', input('name', { required: true })), field('Points', input('points', { type: 'number', value: 10 })))], 'Set points', async (v) => { await api('/roles', 'POST', { name: v.name, points: Number(v.points) }); await state.show() }))]
  } },
  totals: { label: 'Totals', owner: true, async render() {
    const rows = await api('/totals')
    return [head('Paid this month', h('button', { onclick: () => downloadCsv('tips.csv', [['Name', 'Role', 'Hours', 'Tips'], ...rows.map((r) => [r.name, r.role, r.minutes / 60, (r.amount / 100).toFixed(2)])]) }, 'Export')), table(['Name', 'Role', 'Hours', 'Tips'], rows.map((r) => tr([r.name, r.role, r.minutes / 60, cash(r.amount)])), 'Nothing paid yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Venue'), form([field('Name', input('venue', { value: state.data.venue, required: true })), field('Currency code', input('currency', { value: currency, maxlength: 3 }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function mePage(token, given) {
  const m = given ?? await api('/public/me/' + token)
  currency = m.currency
  const send = async (body) => { await mePage(token, await api('/public/me/' + token, 'POST', body)); toast('Sent') }
  swap(root, h('div', { class: 'page stack' }, h('p', { class: 'muted' }, m.venue), h('h1', {}, m.name), m.pools.map((p) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('b', {}, `${p.label} · ${p.date}`), badge(p.stage, tone[p.stage])), h('p', { class: 'big' }, cash(p.amount)), h('p', {}, `${p.hours} hours at ${p.points} points = ${p.percent}% of ${cash(p.total)} between ${p.people}`), p.stage !== 'paid' && (p.agreed ? badge('you agreed', 'good') : [h('button', { class: 'primary', onclick: guard(() => send({ pool: p.id, agree: true })) }, 'That’s right'), form([field('Something wrong?', input('query', { value: p.query, required: true }))], 'Raise it', (v) => send({ pool: p.id, agree: false, query: v.query }))]))), !m.pools.length && h('p', {}, 'No tips counted yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Splitshift', screens, load: async () => { const s = await api('/settings'); currency = s.currency; return { title: s.venue, ...s } } })
guard(() => (q.has('me') ? mePage(q.get('me')) : app.show()))()
