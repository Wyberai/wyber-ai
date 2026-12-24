import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { available: 'good', low: 'warn', sold: 'bad' }
const art = (w, i) => h('div', { class: 'frame' }, h('div', { class: `art v${i % 4}`, style: `--a:${w.colours[0]};--b:${w.colours[1] ?? w.colours[0]};--c:${w.colours[2] ?? '#eee'}` }))

async function wallPage() {
  const w = await api('/public/wall')
  const open = (p) => () => { const d = dialog(`${p.title}, ${p.artist_name}`, h('div', { class: 'stack' }, h('p', {}, `${p.medium}, ${p.size}, ${p.year}. Edition of ${p.edition}, ${p.left} left.`), h('b', {}, money(p.price, w.currency)), p.left > 0 && form([field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Reserve a print', async (v) => { const r = await api('/public/reserve', 'POST', { ...v, work: p.id }); d.close(); toast(`Number ${r.number} is yours until ${r.until}`); await wallPage() }))) }
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, w.gallery), h('div', { class: 'wall' }, w.works.map((p, i) => h('button', { class: 'piece', style: `--i:${i}`, onclick: open(p) }, art(p, i), h('div', { class: 'label' }, h('b', {}, p.title), h('span', {}, p.artist_name), badge(p.left ? `${p.left} of ${p.edition}` : 'sold out', tone[p.stage])), p.left === 0 && h('i', { class: 'dot' }))), !w.works.length && h('p', {}, 'The walls are being hung.'))))
}
async function certPage(code) {
  const c = await api('/public/cert/' + encodeURIComponent(code))
  swap(root, h('div', { class: 'page certificate stack' }, h('p', {}, `${c.gallery} · certificate of authenticity`), h('h1', {}, c.title), h('p', {}, `${c.artist}, ${c.year} · ${c.medium}, ${c.size}`), h('div', { class: 'number' }, `${c.number} / ${c.edition}`), h('p', {}, `Sold ${c.sold}. Certificate ${code.toUpperCase()}.`)))
}
async function artistPage(token) {
  const a = await api('/public/artist/' + token)
  swap(root, h('div', { class: 'page stack' }, h('p', {}, a.gallery), h('h1', {}, a.name), h('p', {}, `Your share is ${a.share}%.`), table(['Work', 'Left', 'Edition'], a.works.map((w) => tr([w.title, w.left, w.edition])), ''), h('h2', {}, 'Owed to you'), table(['Work', 'Number', 'Sold', 'Your share'], a.owed.map((o) => tr([o.title, o.number, o.sold, money(o.due, a.currency)])), 'Nothing outstanding.'), h('h2', {}, 'Paid'), table(['Date', 'Amount', 'Reference'], a.paid.map((p) => tr([p.date, money(p.amount, a.currency), p.ref])), 'No payments yet.')))
}

const screens = {
  desk: { label: 'Desk', async render(state) {
    const d = await api('/gallery')
    const post = async (path, body = {}) => { const r = await api(path, 'POST', body); await state.show(); return r }
    return [head('Desk', h('a', { href: '/?wall', target: '_blank' }, 'Public wall')), h('h2', {}, 'Reserved'), table(['Work', 'No.', 'Collector', 'Held to', 'Price', ''], d.reserved.map((p) => tr([p.title, `${p.number}/${p.edition}`, `${p.name}, ${p.email}`, p.until, money(p.price, d.currency), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(async () => { if (confirm(`Paid ${money(p.price, d.currency)}?`)) { const r = await post(`/prints/${p.id}/sold`); toast(`Certificate ${r.cert}`) } }) }, 'Sold'), h('button', { onclick: guard(() => post(`/prints/${p.id}/release`)) }, 'Release'))])), 'Nothing reserved.'), h('h2', {}, 'Sales'), table(['Work', 'No.', 'Collector', 'Day', 'Price', 'Certificate'], d.sales.map((s) => tr([s.title, `${s.number}/${s.edition}`, s.name, s.sold, money(s.price, d.currency), h('a', { href: '/?cert=' + s.cert, target: '_blank' }, s.cert)])), 'No sales yet.')]
  } },
  artists: { label: 'Artists', owner: true, async render(state) {
    const [a, d] = [await api('/artists'), await api('/gallery')]
    const addWork = () => { const x = dialog('New work', form([field('Artist', select('artist', a.artists.map((r) => [r.id, r.name]), a.artists[0]?.id)), field('Title', input('title', { required: true })), h('div', { class: 'row' }, field('Medium', input('medium', { value: 'Screen print' })), field('Size', input('size', { value: '50 × 70 cm' })), field('Year', input('year', { type: 'number', value: Number(d.today.slice(0, 4)) }))), h('div', { class: 'row' }, field('Edition of', input('edition', { type: 'number', value: 25 })), field('Price', input('price', { type: 'number', step: '0.01', required: true }))), field('Colours for the preview, three hex codes', input('colours', { value: '#203a5c #d9772f #f2e3c6' }))], 'Hang it', async (v) => { await api('/works', 'POST', { ...v, year: Number(v.year), edition: Number(v.edition), price: toCents(v.price) }); x.close(); await state.show() })) }
    return [head('Artists', a.artists.length > 0 && h('button', { class: 'primary', onclick: addWork }, 'New work')), table(['Name', 'Share', 'Sold', 'Owed', ''], a.artists.map((r) => tr([r.name, `${r.share}%`, r.sold, money(r.owed, a.currency), h('div', { class: 'row' }, r.owed > 0 && h('button', { class: 'primary', onclick: guard(async () => { const ref = prompt(`Reference for paying ${r.name} ${money(r.owed, a.currency)}`); if (ref) { await api(`/artists/${r.id}/pay`, 'POST', { ref }); await state.show() } }) }, 'Record payment'), h('a', { href: '/?artist=' + r.token, target: '_blank' }, 'Their page'))])), 'No artists yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Their share, percent', input('share', { type: 'number', value: 60 }))), field('Short biography', input('bio'))], 'Add or update artist', async (v) => { await api('/artists', 'POST', { ...v, share: Number(v.share) }); await state.show() })), h('h2', {}, 'On the wall'), table(['Work', 'Artist', 'Left', ''], d.works.map((w) => tr([w.title, w.artist_name, `${w.left}/${w.edition}`, h('button', { onclick: guard(async () => { if (confirm(`Take down ${w.title}?`)) { await api(`/works/${w.id}/withdraw`, 'POST', {}); await state.show() } }) }, 'Take down')])), 'Nothing hung.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Gallery'), form([field('Name', input('gallery', { value: s.gallery, required: true })), h('div', { class: 'row' }, field('Reservations last, days', input('reserveDays', { type: 'number', value: s.reserveDays })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Gallerywall', screens, load: async () => { const s = await api('/settings'); return { title: s.gallery, ...s } } })
guard(() => (q.has('wall') ? wallPage() : q.has('cert') ? certPage(q.get('cert')) : q.has('artist') ? artistPage(q.get('artist')) : app.show()))()
