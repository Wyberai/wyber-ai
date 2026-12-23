import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, bars, money, when, adminCards, shell } from '/ui.js'

const root = $('#root')
const MARK = { electric: '⚡', accessible: '♿', van: 'VAN', car: '' }
const lotMap = (bays, onpick) => h('div', { class: 'tarmac' }, bays.map((b, i) => h('button', { class: `bay ${b.stage}`, style: `--i:${i}`, disabled: !onpick || (b.stage !== 'free' && !b.plate), onclick: onpick && (() => onpick(b)), 'aria-label': `Bay ${b.code}, ${b.stage}` }, h('small', {}, `${b.code} ${MARK[b.kind]}`), b.stage === 'taken' || b.stage === 'held' ? h('span', { class: 'car' }) : null, b.plate && h('b', {}, b.plate))))

async function lotPage() {
  const l = await api('/public/lot')
  const pick = (b) => { if (b.stage !== 'free') return; const d = dialog(`Hold bay ${b.code}`, form([field('Number plate', input('plate', { required: true })), field('Email', input('email', { type: 'email', required: true }))], `Hold for ${l.holdMinutes} minutes`, async (v) => { const r = await api('/public/hold', 'POST', { ...v, bay: b.id }); d.close(); location.search = '?stay=' + r.token })) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, l.lot), h('p', {}, `${money(l.hourly, l.currency)} an hour, ${money(l.dayMax, l.currency)} a day at most. First ${l.grace} minutes free. ${l.bays.filter((b) => b.stage === 'free').length} bays free.`), lotMap(l.bays, pick)))
}
async function stayPage(token, given) {
  const s = given ?? await api('/public/stay/' + token)
  swap(root, h('div', { class: 'page card stack' }, h('p', {}, s.lot), h('h1', {}, `Bay ${s.bay}`), h('div', { class: 'plate' }, s.plate), s.state === 'held' && h('p', {}, `Held until ${when(s.arrivesBy)}`), s.state === 'in' && h('p', {}, `Parked since ${when(s.since)} · ${money(s.fee, s.currency)} so far`), s.state === 'out' && h('p', {}, `${money(s.fee, s.currency)} ${s.paid ? 'paid' : 'to pay'}`), badge(s.state, ['lapsed', 'released'].includes(s.state) ? 'bad' : 'good'), s.state === 'held' && h('button', { onclick: guard(async () => stayPage(token, await api(`/public/stay/${token}/release`, 'POST', {}))) }, 'Release the bay')))
}

const screens = {
  gate: { label: 'Gate', async render(state) {
    const d = await api('/lot')
    const gate = (dir, label) => form([h('div', { class: 'row' }, field('Number plate', input('plate', { required: true, autocomplete: 'off' })))], label, async (v) => { const r = await api('/gate/' + dir, 'POST', v); await state.show(); toast(dir === 'in' ? `Bay ${r.bay}${r.booked ? ' (held)' : ''}` : r.fee ? `Take ${money(r.fee, d.currency)} · ${r.minutes} min` : 'Nothing to pay') })
    const open = (b) => { const x = dialog(`Bay ${b.code}`, h('div', { class: 'stack' }, b.plate ? h('p', {}, `${b.plate} · ${b.since ? 'in ' + when(b.since) : 'held to ' + when(b.arrivesBy)}`) : h('button', { onclick: guard(async () => { await api('/bays/' + b.id, 'POST', { closed: b.stage !== 'closed' }); x.close(); await state.show() }) }, b.stage === 'closed' ? 'Open bay' : 'Close bay'))) }
    return [head('Gate', h('a', { href: '/?park', target: '_blank' }, 'Driver page')), h('div', { class: 'split' }, h('div', { class: 'card' }, gate('in', 'Car in')), h('div', { class: 'card' }, gate('out', 'Car out'))), lotMap(d.bays.map((b) => ({ ...b, plate: b.plate ?? (b.stage === 'free' || b.stage === 'closed' ? '' : null) })), open), d.unpaid.length > 0 && [h('h2', {}, 'To collect'), table(['Plate', 'Bay', 'Left', 'Owes', ''], d.unpaid.map((u) => tr([u.plate, u.code, when(u.out_at), money(u.fee, d.currency), h('div', { class: 'row' }, ['cash', 'card'].map((how) => h('button', { onclick: guard(async () => { await api(`/stays/${u.id}/paid`, 'POST', { how }); await state.show() }) }, how)))])), '')]]
  } },
  money: { label: 'Takings', owner: true, async render(state) {
    const [t, d] = [await api('/takings'), await api('/lot')]
    return [head('Takings and passes'), bars('Paid per day, cents', t.days), table(['Plate', 'Name', 'Valid to'], d.passes.map((p) => tr([p.plate, p.name, p.until < d.today ? badge(p.until, 'bad') : p.until])), 'No passes.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Plate', input('plate', { required: true })), field('Name', input('name', { required: true })), field('Months', input('months', { type: 'number', value: 1, min: 1, max: 12 })))], 'Issue pass', async (v) => { await api('/passes', 'POST', { ...v, months: Number(v.months) }); await state.show() })), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Bay code', input('code', { required: true })), field('Kind', select('kind', [['car', 'Car'], ['electric', 'Electric'], ['accessible', 'Accessible'], ['van', 'Van']], 'car')))], 'Add bay', async (v) => { await api('/bays', 'POST', v); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Lot and tariff'), form([field('Name', input('lot', { value: s.lot, required: true })), h('div', { class: 'row' }, field('Per hour, cents', input('hourly', { type: 'number', value: s.hourly })), field('Most per day, cents', input('dayMax', { type: 'number', value: s.dayMax }))), h('div', { class: 'row' }, field('Free minutes', input('grace', { type: 'number', value: s.grace })), field('Hold, minutes', input('holdMinutes', { type: 'number', value: s.holdMinutes })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Parklot', screens, load: async () => { const s = await api('/settings'); return { title: s.lot, ...s } } })
guard(() => (q.has('park') ? lotPage() : q.has('stay') ? stayPage(q.get('stay')) : app.show()))()
