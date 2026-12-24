import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, bars, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const ledger = () => h('div', { class: 'ledger', 'aria-hidden': 'true' }, [62, 40, 78, 55, 90, 70, 98].map((v, i) => h('i', { style: `--v:${v}%;--i:${i}` })))
const area = (name, rows, label) => h('textarea', { name, rows, 'aria-label': label, required: true })

async function site() {
  const f = await api('/public/firm')
  const kind = select('kind', f.kinds.map((k) => [k, k]))
  swap(root, h('div', { class: 'site' },
    h('header', {}, h('strong', {}, f.firm), h('a', { href: '#fees' }, 'Fees'), h('a', { href: '#how' }, 'How'), h('a', { class: 'cta', href: '#call' }, 'Free call')),
    h('section', { class: 'giant' }, h('h1', {}, 'Books done before the deadline panic'), h('p', {}, 'A small firm that answers the phone, sends plain reminders and tells you what to set aside each month.'), ledger()),
    h('section', { id: 'fees' }, h('h2', {}, 'Fixed monthly fees'), f.plans.map((p) => h('button', { class: 'line', onclick: () => { kind.value = p.kind; document.getElementById('call').scrollIntoView({ behavior: 'smooth' }) } }, h('strong', {}, p.name), h('span', {}, p.kind), h('b', {}, `${money(p.monthly, f.currency)} / month`)))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Short call', 'Fixed monthly fee', 'Reminders before every date'].map((x) => h('li', {}, x)))),
    h('section', { id: 'call', class: 'card' }, h('h2', {}, 'Book a free call'), form([field('You are a', kind), field('Call time', select('call', f.calls.map((c) => [c, `${day(c.slice(0, 10))} ${c.slice(11)}`]))), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Book a free call', async (v) => { const r = await api('/public/clients', 'POST', v); location.href = `/?client=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Office sign-in'), h('span', {}, f.phone))))
}

async function clientPage(token, given) {
  const c = given ?? await api('/public/client/' + token)
  const post = async (body) => clientPage(token, await api('/public/client/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, c.name), c.state === 'call' ? h('div', { class: 'card' }, h('h2', {}, 'Your free call'), h('p', {}, `We will ring ${day(c.call.slice(0, 10))} at ${c.call.slice(11)}.`)) : [
    c.plan && h('p', { class: 'muted' }, `${c.plan.name} · ${money(c.plan.monthly, c.currency)} a month`),
    h('div', { class: 'card stack' }, h('h2', {}, 'Set aside'), h('p', { class: 'figure' }, money(c.aside.set_aside, c.currency)), h('p', { class: 'muted' }, `${c.aside.rate}% of ${money(c.aside.profit, c.currency)} profit this tax year. A guide, not your tax bill.`), c.aside.months.length > 0 && bars('Profit by month', c.aside.months.map((m) => ({ name: m.month.slice(5), value: Math.max(0, m.profit / 100) }))), form([h('div', { class: 'row' }, field('Month', input('month', { type: 'month', value: c.today.slice(0, 7), max: c.today.slice(0, 7), required: true })), field('Profit', input('profit', { type: 'number', step: '0.01', required: true })))], 'Save month', (v) => post({ what: 'profit', month: v.month, profit: toCents(v.profit) }))),
    c.filings.map((f) => h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', {}, f.what), badge(f.filed ? 'filed' : `due ${day(f.due)}`, f.filed ? 'good' : f.due < c.today ? 'bad' : 'warn')), !f.filed && f.records.map((r) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!r.got, onchange: guard(() => post({ what: 'sent', record: r.id })) }), `I have sent: ${r.label}`))))], h('p', { class: 'muted' }, `This address is private to you. Questions: ${c.phone}.`)))
}

const admin = () => shell({ root, appName: 'Greyfield Accountants', screens: {
  due: { label: 'Dates', async render(state) {
    const d = await api('/office')
    return [head('Due in 45 days', d.due.length > 0 && h('button', { class: 'primary', onclick: guard(async () => { const r = await api('/remind', 'POST', {}); alert(`${r.sent} reminders queued`) }) }, 'Chase missing records')), d.due.map((f) => h('div', { class: 'card row between' }, `${day(f.due)} · ${f.name} · ${f.what}`, h('span', { class: 'row' }, badge(f.missing ? `${f.missing} missing` : 'ready', f.missing ? 'warn' : 'good'), !f.missing && h('button', { onclick: guard(async () => { await api(`/filings/${f.id}/file`, 'POST', {}); await state.show() }) }, 'Mark filed')))), !d.due.length && h('p', { class: 'muted' }, 'Nothing due soon.')]
  } },
  clients: { label: 'Clients', async render(state) {
    const d = await api('/office')
    const own = state.me.role === 'owner'
    const rows = []
    for (const c of d.clients) {
      const f = state.open === c.id && c.state === 'client' ? await api(`/clients/${c.id}`) : null
      rows.push(h('div', { class: 'card stack' }, h('button', { class: 'ghost row between', 'aria-expanded': String(state.open === c.id), onclick: () => { state.open = state.open === c.id ? null : c.id; state.show() } }, h('span', {}, `${c.name} · ${c.kind}${c.plan ? ` · ${c.plan}` : ''}`), badge(c.state === 'call' ? `call ${c.call}` : 'client', c.state === 'call' ? 'warn' : 'good')), state.open === c.id && [h('p', { class: 'muted' }, `${c.phone} · ${c.email}`), own && form([h('div', { class: 'row' }, field('Plan', select('plan', d.plans.map((p) => [p.id, `${p.name} · ${money(p.monthly, d.currency)}`]))), field('Set aside %', input('rate', { type: 'number', value: c.rate })))], c.state === 'call' ? 'Sign up' : 'Change plan', async (v) => { await api(`/clients/${c.id}/plan`, 'POST', v); await state.show() }), f && [f.filings.map((x) => h('p', {}, `${x.what} · due ${day(x.due)} · ${x.filed ? 'filed' : `${x.records.filter((r) => !r.got).length} missing`}`)), form([field('What is due', input('what', { required: true })), h('div', { class: 'row' }, field('Date', input('due', { type: 'date', required: true })), field('Repeat every (months)', input('every', { type: 'number', value: 12 }))), field('Records needed, one a line', area('needs', 3, 'Records needed'))], 'Add date', async (v) => { await api(`/clients/${c.id}/filings`, 'POST', v); await state.show() })], own && h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Close ${c.name}’s file?`)) { await api(`/clients/${c.id}/leave`, 'POST', {}); await state.show() } }) }, 'Close file')]))
    }
    return [head('Clients'), rows, !rows.length && h('p', { class: 'muted' }, 'No clients yet.')]
  } },
  fees: { label: 'Fees', owner: true, async render(state) { const d = await api('/office'); return [head('Fees'), d.plans.map((p) => h('div', { class: 'card' }, h('strong', {}, p.name), form([field('Monthly fee', input('monthly', { type: 'number', value: p.monthly / 100 }))], 'Save', async (v) => { await api(`/plans/${p.id}`, 'POST', { monthly: toCents(v.monthly) }); await state.show() })))] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('client')) guard(() => clientPage(q.get('client')))()
else guard(site)()
