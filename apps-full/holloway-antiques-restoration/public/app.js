import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const area = (name, label) => h('textarea', { name, rows: 3, 'aria-label': label, required: true })
const STATE = { photos: 'waiting on photos and our view', estimated: 'your decision', agreed: 'bring it in', queue: 'waiting for the bench', bench: 'on the bench', ready: 'ready to collect', home: 'home again', declined: 'declined', leave: 'best left as it is' }
const gallery = (list) => h('div', { class: 'gallery' }, list.map((p) => h('figure', {}, h('img', { src: `data:${p.type};base64,${p.data}`, alt: p.note || `${p.stage} photo` }), h('figcaption', {}, `${p.stage}${p.note ? ` · ${p.note}` : ''}`))))
const shrink = async (file) => { const img = await createImageBitmap(file); const scale = Math.min(1, 1200 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82).split(',')[1] }
const uploader = (label, send) => { const pick = h('input', { type: 'file', accept: 'image/*', 'aria-label': label, required: true }), note = h('input', { placeholder: 'What does it show?', 'aria-label': 'Photo note', maxlength: 200 }); return h('form', { class: 'stack', onsubmit: guard(async (e) => { e.preventDefault(); if (pick.files[0]) await send({ type: 'image/jpeg', data: await shrink(pick.files[0]), note: note.value }) }) }, h('label', {}, label, pick), note, h('button', {}, 'Add photo')) }
const art = () => h('div', { class: 'mosaic', 'aria-hidden': 'true' }, Array.from({ length: 9 }, (_, i) => h('i', { style: `--i:${i}` })))

async function site() {
  const s = await api('/public/workshop')
  const work = ['Chair re-glue', 'French polishing', 'Reupholstery', 'Caning', 'Drawer repair', 'Brass cleaning', 'Veneer patch', 'Clock case']
  swap(root, h('div', { class: 'site' },
    h('header', { class: 'top' }, h('strong', {}, s.workshop), h('nav', {}, h('a', { href: '#work' }, 'Bench work'), h('a', { href: '#send' }, 'Send photos'))),
    h('section', { class: 'hero' }, h('div', {}, h('h1', {}, 'The chair your grandmother sat in'), h('p', {}, 'A bench restorer who repairs rather than replaces and says when a piece is better left alone.'), h('a', { class: 'cta', href: '#send' }, 'Send photos')), art()),
    h('section', { id: 'work' }, h('h2', {}, 'At the bench'), h('div', { class: 'tilts' }, work.map((w) => h('a', { class: 'tilt', href: '#send' }, w)))),
    h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Send photos', 'Honest estimate', 'Restored and returned'].map((x) => h('li', {}, x)))),
    h('section', { id: 'send', class: 'card' }, h('h2', {}, 'Tell us about the piece'), form([field('What is it?', input('piece', { required: true })), field('Mostly', select('craft', s.crafts.map((c) => [c, c]))), field('Its story and what is wrong', area('story', 'Its story and what is wrong')), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Next: add photos', async (v) => { const r = await api('/public/pieces', 'POST', v); location.href = `/?piece=${r.token}` })),
    h('footer', {}, h('a', { href: '/?admin' }, 'Workshop sign-in'))))
}

async function piecePage(token, given) {
  const p = given ?? await api('/public/piece/' + token)
  const post = async (body) => piecePage(token, await api('/public/piece/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, p.workshop), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${p.piece} · ${p.ref}`), badge(STATE[p.state], ['ready', 'home'].includes(p.state) ? 'good' : 'warn')), p.verdict && h('p', {}, p.verdict), p.low != null && p.state !== 'ready' && h('p', { class: 'figure' }, `${money(p.low, p.currency)} to ${money(p.high, p.currency)} · about ${p.weeks} weeks`), p.final != null && h('p', { class: 'figure' }, `${money(p.final, p.currency)} to pay on collection`),
      p.state === 'estimated' && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Go ahead?')) await post({ what: 'agree' }) }) }, 'Go ahead'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Decline?')) await post({ what: 'decline' }) }) }, 'No thanks'))),
    p.photos.length > 0 && h('div', { class: 'card' }, gallery(p.photos)),
    ['photos', 'estimated'].includes(p.state) && h('div', { class: 'card' }, uploader('A photo of the piece', (body) => post({ what: 'photo', ...body }))), h('p', { class: 'muted' }, 'This address is your page.')))
}

function card(p, state, d) {
  const post = async (body) => { await api(`/pieces/${p.id}`, 'POST', body); await state.show() }
  const seen = h('div')
  return h('details', { class: 'card', open: state.open === p.id, ontoggle: (e) => { if (e.target.open) state.open = p.id } }, h('summary', {}, `${p.ref} · ${p.piece} · ${p.craft} `, badge(STATE[p.state], p.state === 'bench' ? 'good' : 'warn')), h('p', {}, p.story), h('p', { class: 'muted' }, `${p.name} · ${p.email}${p.low != null ? ` · ${money(p.low, d.currency)} to ${money(p.high, d.currency)}` : ''}`), p.photos > 0 && h('button', { class: 'ghost', onclick: guard(async () => swap(seen, gallery(await api(`/pieces/${p.id}/photos`)))) }, `See ${p.photos} photos`), seen,
    ['photos', 'estimated'].includes(p.state) && [form([field('Your honest view', area('verdict', 'Your honest view')), h('div', { class: 'row' }, field('From', input('low', { type: 'number', required: true })), field('Up to', input('high', { type: 'number', required: true })), field('Weeks', input('weeks', { type: 'number', min: 1, value: 4 })))], 'Send estimate', (v) => post({ what: 'estimate', verdict: v.verdict, low: toCents(v.low), high: toCents(v.high), weeks: v.weeks })), form([field('Why it is better left alone', area('verdict', 'Why it is better left alone'))], 'Advise leaving it', (v) => post({ what: 'leave', ...v }))],
    p.state === 'agreed' && h('button', { onclick: guard(() => post({ what: 'received' })) }, 'It has arrived'),
    p.state === 'queue' && h('button', { onclick: guard(() => post({ what: 'bench' })) }, 'On the bench'),
    ['queue', 'bench'].includes(p.state) && uploader(`Workshop photo of ${p.ref}`, (body) => post({ what: 'photo', ...body })),
    p.state === 'bench' && form([field('Final price', input('final', { type: 'number', step: '0.01', required: true }))], 'Finished', (v) => post({ what: 'finish', final: toCents(v.final) })),
    ['queue', 'bench'].includes(p.state) && form([field('What we found', area('verdict', 'What we found')), field('New top price', input('high', { type: 'number', required: true }))], 'Ask before going over', (v) => post({ what: 'revise', verdict: v.verdict, high: toCents(v.high) })),
    p.state === 'ready' && h('button', { onclick: guard(() => post({ what: 'collected' })) }, 'Paid and collected'))
}

const admin = () => shell({ root, appName: 'Holloway Antiques Restoration', screens: {
  bench: { label: 'Bench', async render(state) { const d = await api('/bench'); return [head('The bench'), d.pieces.map((p) => card(p, state, d)), !d.pieces.length && h('p', { class: 'muted' }, 'Nothing waiting.')] } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('piece')) guard(() => piecePage(q.get('piece')))()
else guard(site)()
