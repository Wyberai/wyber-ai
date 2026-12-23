import { $, h, api, toast, dialog, field, input, form, select } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const today = () => new Date().toLocaleDateString('en-CA')
const tone = { available: 'good', out: 'warn', reserved: 'warn', late: 'bad', 'in repair': 'bad' }

function book(state, items, preset) {
  const d = dialog('Book equipment', form([field('Item', select('itemId', items.filter((i) => !i.broken).map((i) => [i.id, `${i.tag} ${i.name}`]), preset)), h('div', { class: 'row' }, field('From', input('from', { type: 'date', value: today(), min: today(), required: true })), field('To', input('to', { type: 'date', value: today(), min: today(), required: true }))), state.me.role === 'owner' && field('For (leave empty for yourself)', input('borrower')), field('What for', input('purpose'))].filter(Boolean), 'Book', async (v) => { await api('/loans', 'POST', v); d.close(); toast('Booked'); await state.show() }))
}

function scanner(state) {
  const tag = h('input', { placeholder: 'Scan or type a tag, then Enter', 'aria-label': 'Tag', autocomplete: 'off' })
  const fault = h('input', { placeholder: 'Damage on return (leave empty if fine)', 'aria-label': 'Damage' })
  const out = h('p', { class: 'scan-result', role: 'status' })
  const go = guard(async () => { const r = await api('/scan', 'POST', { tag: tag.value, fault: fault.value }); out.textContent = `${r.item} ${r.action} · ${r.borrower}${r.due ? ' · back ' + r.due : ''}${r.late ? ` · ${r.late} days late` : ''}`; tag.value = ''; fault.value = ''; tag.focus() })
  tag.addEventListener('keydown', (e) => { if (e.key === 'Enter') go() })
  return h('div', { class: 'scanner stack' }, h('b', {}, 'Desk'), tag, fault, h('button', { class: 'primary', onclick: go }, 'Check out / in'), out)
}

const screens = {
  shelf: { label: 'Shelf', async render(state) {
    const items = await api('/items')
    const boss = state.me.role === 'owner'
    const add = () => { const d = dialog('New item', form([field('Tag', input('tag', { required: true })), field('Name', input('name', { required: true })), field('Category', input('category', { required: true })), field('Value', input('value', { type: 'number', step: '0.01', value: 0 })), field('Longest loan (days)', input('maxDays', { type: 'number', value: 7 }))], 'Add', async (v) => { await api('/items', 'POST', { ...v, value: toCents(v.value), maxDays: Number(v.maxDays) }); d.close(); await state.show() })) }
    const open = (i) => { const d = dialog(`${i.tag} · ${i.name}`, h('div', { class: 'stack' }, h('p', {}, badge(i.state, tone[i.state]), !!i.with && ` with ${i.with}, due ${i.due}`), !!i.broken && h('p', {}, i.broken), h('p', { class: 'muted' }, `${i.category} · worth ${money(i.value, 'USD')} · up to ${i.max_days} days`), !!i.next && h('p', {}, `Next booked by ${i.next.borrower} from ${i.next.from_date}`), !i.broken && h('button', { class: 'primary', onclick: () => { d.close(); book(state, items, i.id) } }, 'Book it'), form([field('Report a fault', input('fault', { required: true }))], 'Send to repair', async (v) => { await api(`/items/${i.id}/fault`, 'POST', v); d.close(); await state.show() }), boss && h('button', { class: 'ghost', onclick: guard(async () => { if (!confirm('Retire this item?')) return; await api('/items/' + i.id, 'DELETE'); d.close(); await state.show() }) }, 'Retire'))) }
    return [head('Equipment', boss && h('button', { onclick: add }, 'New item'), h('button', { class: 'primary', onclick: () => book(state, items) }, 'Book')), scanner(state), h('div', { class: 'shelf' }, items.map((i) => h('button', { class: 'bin ' + i.state.replace(' ', '-'), onclick: () => open(i) }, h('code', {}, i.tag), h('b', {}, i.name), h('small', { class: 'muted' }, i.with ? `${i.with} · due ${i.due}` : i.category), badge(i.state, tone[i.state]))))]
  } },
  calendar: { label: 'Calendar', async render() {
    const w = await api('/week')
    return [head('Next two weeks'), h('div', { class: 'scroll' }, h('table', { class: 'plan' }, h('thead', {}, h('tr', {}, h('th', {}, 'Item'), w.days.map((d) => h('th', {}, d.slice(8))))), h('tbody', {}, w.rows.map((r) => h('tr', {}, h('td', {}, `${r.tag} ${r.name}`), r.cells.map((c) => h('td', { class: r.broken ? 'fix' : c ? (c.out_at ? 'out' : 'held') : '', title: c?.borrower ?? '' }, c ? c.borrower.slice(0, 2) : '')))))))]
  } },
  loans: { label: 'Loans', async render(state) {
    const rows = await api('/loans')
    return [head('Loans'), table(['Item', 'Who', 'From', 'To', 'State', ''], rows.map((l) => tr([`${l.tag} ${l.item}`, l.borrower, l.from_date, l.to_date, l.back_at ? badge('returned ' + l.back_at + (l.condition !== 'good' ? ' · damaged' : ''), l.condition === 'good' ? 'good' : 'bad') : l.out_at ? badge(l.to_date < today() ? 'late' : 'out', l.to_date < today() ? 'bad' : 'warn') : badge('booked', ''), !l.out_at && (state.me.role === 'owner' || l.user_id === state.me.id) && h('button', { class: 'ghost', onclick: guard(async () => { await api('/loans/' + l.id, 'DELETE'); await state.show() }) }, 'Cancel')])), 'No bookings yet.')]
  } },
  repairs: { label: 'Repairs', async render(state) {
    const rows = await api('/repairs')
    return [head('Repairs'), table(['Item', 'Fault', 'Reported', 'Fixed', 'Cost'], rows.map((r) => tr([`${r.tag} ${r.item}`, r.fault, r.reported, r.fixed ?? (state.me.role === 'owner' ? h('button', { onclick: guard(async () => { const cost = prompt('Repair cost', '0'); if (cost === null) return; await api(`/repairs/${r.id}/fixed`, 'POST', { cost: toCents(cost) }); await state.show() }) }, 'Mark fixed') : 'waiting'), r.fixed ? money(r.cost, 'USD') : ''])), 'Nothing broken.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Organisation'), form([field('Name', input('organisation', { value: state.data.organisation, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const app = shell({ root, appName: 'Kitbay', screens, load: async () => { const s = await api('/settings'); return { title: s.organisation, ...s } } })
guard(app.show)()
