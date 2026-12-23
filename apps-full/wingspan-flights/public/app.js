import { $, h, api, field, input, form } from '/kit.js'
import { guard, badge, stat, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const sky = () => h('div', { class: 'horizon' }, h('div', { class: 'ball' }, h('i')), h('b'))
const hrs = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
const tone = { flown: '', reviewed: 'warn', signed: 'good' }
const line = (f) => [h('div', { class: 'row between' }, h('strong', {}, `${f.dep} → ${f.arr} · ${hrs(f.minutes)}`), badge(f.stage, tone[f.stage])), h('p', { class: 'muted' }, [f.date, f.reg, f.type, `${f.off}–${f.on_}`, f.night ? `night ${hrs(f.night)}` : '', f.pic ? 'PIC' : 'dual', f.by_ && `signed ${f.by_}`].filter(Boolean).join(' · ')), f.note && h('p', {}, f.note)]
const current = (label, r) => sheet('', h('div', { class: 'row between' }, h('span', {}, `${label}: ${r.have} of ${r.need} landings in ${r.days} days`), badge(r.until ? `to ${r.until}` : 'short', r.until ? 'good' : 'bad')))

const tabs = {
  book: { label: 'Logbook', icon: '📘', async render(state) {
    const d = await api('/logbook')
    const act = (f, path, method = 'POST') => guard(async () => { await api(`/flights/${f.id}${path}`, method, method === 'POST' ? {} : undefined); await state.show() })
    return [sky(), h('div', { class: 'stats' }, stat('Total', hrs(d.totals.minutes)), stat('PIC', hrs(d.totals.pic)), stat('Night', hrs(d.totals.night)), stat('28 days', hrs(d.last28.minutes))), current('Day', d.recency.day), current('Night', d.recency.night), ...d.flights.map((f) => sheet('', ...line(f), h('div', { class: 'row' }, f.stage === 'flown' && h('button', { onclick: act(f, '/review') }, 'Ready to sign'), f.stage !== 'signed' && h('button', { class: 'ghost', onclick: () => { if (confirm('Delete this entry?')) act(f, '', 'DELETE')() } }, 'Delete')))), !d.flights.length && sheet('', h('p', {}, 'No flights yet.'))]
  } },
  log: { label: 'Log', icon: '➕', async render(state) {
    const d = await api('/logbook')
    const last = d.flights[0]
    const num = (name, label) => field(label, input(name, { type: 'number', min: 0, value: 0 }))
    return [sheet('Log a flight', form([h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today, max: d.today })), field('Registration', input('reg', { required: true, value: last?.reg ?? '' })), field('Type', input('type', { value: last?.type ?? '' }))), h('div', { class: 'row' }, field('From', input('dep', { required: true, value: last?.arr ?? '', maxlength: 4 })), field('To', input('arr', { required: true, maxlength: 4 }))), h('div', { class: 'row' }, field('Off blocks', input('off', { type: 'time', required: true })), field('On blocks', input('on', { type: 'time', required: true }))), h('div', { class: 'row' }, num('night', 'Night, min'), num('day_ldg', 'Day ldg'), num('night_ldg', 'Night ldg')), h('label', { class: 'row' }, input('pic', { type: 'checkbox', checked: true }), 'I was pilot in command'), field('Remarks', input('note'))], 'Add to logbook', async (v) => { await send('/flights', 'POST', { ...v, pic: !!v.pic }); await state.show('book') }))]
  } },
  sign: { label: 'Sign', icon: '✒️', async render(state) {
    const export_ = h('button', { onclick: guard(async () => downloadCsv('logbook.csv', (await api('/export')).rows)) }, 'Download my logbook')
    const note = sheet('', h('p', { class: 'muted' }, 'Check the recency figures against the rules for your own licence. This is not an official logbook unless your authority accepts it.'))
    if (state.me.role !== 'owner') return [export_, note]
    const d = await api('/pilots')
    return [...d.pilots.flatMap((p) => p.waiting.map((f) => sheet(p.name, ...line(f), h('button', { class: 'primary', onclick: guard(async () => { await api(`/flights/${f.id}/sign`, 'POST', {}); await state.show() }) }, 'Sign this entry')))), !d.pilots.some((p) => p.waiting.length) && sheet('', h('p', {}, 'Nothing waiting for your signature.')), export_, note]
  } },
}

phone({ root: $('#root'), appName: 'Wingspan Flights', tabs }).show()
