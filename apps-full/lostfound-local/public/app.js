import { $, h, api, field, input, select, form, swap, dialog, toast } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, sheet } from '/phone.js'

const root = $('#root')
const radar = () => h('div', { class: 'radar' }, h('i'), h('span', {}, '🔑'))
const shrink = (file) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 700 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.72)) }; img.onerror = () => reject(new Error('That is not a picture')); img.src = URL.createObjectURL(file) })
const line = (i) => h('p', { class: 'muted' }, [i.category, i.colour, i.area, i.date].filter(Boolean).join(' · '))
const shell = (title, ...body) => swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, title)), h('main', { class: 'stack' }, ...body)))

async function board(kind = '', q = '') {
  const d = await api('/public/board')
  const search = input('q', { placeholder: 'Search', value: q, 'aria-label': 'Search' })
  search.addEventListener('change', () => guard(() => board(kind, search.value))())
  const list = d.items.filter((i) => (!kind || i.kind === kind) && (!q || `${i.what} ${i.area} ${i.category}`.toLowerCase().includes(q.toLowerCase())))
  const ask = (i) => () => { const box = dialog(i.kind === 'found' ? 'Is it yours?' : 'Have you found it?', form([field(i.kind === 'found' ? 'Describe something only the owner would know' : 'Where and when you found it', input('proof', { required: true })), field('Your email', input('email', { type: 'email', required: true }))], 'Send', async (v) => { await api('/public/claim', 'POST', { item: i.id, ...v }); box.close(); toast('Sent. Your email stays private unless they accept.') })) }
  shell(d.town, radar(), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => reportPage('lost')) }, 'I lost something'), h('button', { class: 'primary', onclick: guard(() => reportPage('found')) }, 'I found something')), search, h('div', { class: 'row' }, [['', 'All'], ['lost', 'Lost'], ['found', 'Found']].map(([v, label]) => h('button', { class: v === kind ? 'on' : '', onclick: guard(() => board(v, q)) }, label))), ...list.map((i) => sheet('', i.photo && h('img', { src: i.photo, alt: i.what, class: 'photo' }), h('div', { class: 'row between' }, h('strong', {}, i.what), badge(i.stage === 'matched' ? 'matched' : i.kind, i.stage === 'matched' ? 'good' : i.kind === 'lost' ? 'warn' : '')), line(i), h('button', { onclick: ask(i) }, i.kind === 'found' ? 'That’s mine' : 'I found it'))), !list.length && sheet('', h('p', {}, 'Nothing listed.')))
}

async function reportPage(kind) {
  const d = await api('/public/board')
  const box = h('div', {})
  box.append(form([field('What it is', input('what', { required: true })), h('div', { class: 'row' }, field('Category', select('category', d.categories.map((c) => [c, c]), 'other')), field('Colour', input('colour'))), h('div', { class: 'row' }, field('Where', input('area', { required: true })), field('When', input('date', { type: 'date', value: d.today, max: d.today }))), field('Hidden detail (never shown on the board)', input('secret', { required: true })), field('Your email (never shown)', input('email', { type: 'email', required: true })), field('Photo (optional; leave the hidden detail out of it)', input('file', { type: 'file', accept: 'image/*' }))], 'Post it', async (v) => { const file = box.querySelector('input[type=file]').files[0]; const r = await api('/public/report', 'POST', { kind, what: v.what, category: v.category, colour: v.colour, area: v.area, date: v.date, secret: v.secret, email: v.email, photo: file ? await shrink(file) : '' }); location.href = `/?post=${r.token}` }))
  shell(kind === 'lost' ? 'I lost something' : 'I found something', sheet('', box), h('button', { class: 'ghost', onclick: guard(() => board()) }, 'Back'))
}

async function minePage(token, given) {
  const d = given ?? await api('/public/mine/' + token)
  const post = (body) => guard(async () => minePage(token, await api('/public/mine/' + token, 'POST', body)))
  shell('Your post', h('p', { class: 'muted' }, 'Keep this link: it is the only way back to your post.'), sheet(d.what, line(d), h('p', {}, `Your hidden detail: ${d.secret}`), badge(d.state, d.state === 'waiting' ? '' : 'good')), d.claims.length > 0 && h('h2', {}, 'Messages'), ...d.claims.map((c) => sheet('', h('p', {}, c.proof), c.state === 'new' ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: post({ what: 'accept', claim: c.id }) }, 'That matches'), h('button', { onclick: post({ what: 'decline', claim: c.id }) }, 'No')) : badge(c.state, c.state === 'accepted' ? 'good' : ''))), d.matches.length > 0 && h('h2', {}, 'Possible matches'), ...d.matches.map((m) => sheet(m.what, line(m))), d.state !== 'returned' && h('button', { onclick: post({ what: 'returned' }) }, 'It’s back where it belongs'), h('a', { href: '/?board' }, 'See the board'))
}

const tabs = {
  posts: { label: 'Posts', icon: '📌', async render(state) {
    const d = await api('/moderate')
    return [radar(), sheet('', h('a', { href: '/?board', target: '_blank' }, 'Open the public board')), ...d.items.map((i) => h('div', { class: 'card row between' }, h('span', {}, `${i.kind}: ${i.what}`, h('small', { class: 'muted' }, ` ${i.area} ${i.date}`)), h('span', { class: 'row' }, badge(i.state, ''), h('button', { class: 'ghost', 'aria-label': `Remove ${i.what}`, onclick: guard(async () => { if (confirm(`Remove ${i.what}?`)) { await api(`/items/${i.id}`, 'DELETE'); await state.show() } }) }, '✕'))))]
  } },
  mail: { label: 'Mail', icon: '✉', async render() {
    const d = await api('/moderate')
    return [sheet('Messages sent or waiting', d.outbox.map((m) => h('p', {}, `${m.recipient}: ${m.subject}`)), !d.outbox.length && h('p', {}, 'Nothing yet.'))]
  } },
}

const q = new URLSearchParams(location.search)
if (q.has('post')) guard(() => minePage(q.get('post')))()
else if (q.has('board')) guard(() => board())()
else phone({ root, appName: 'Lost & Found Local', tabs }).show()
