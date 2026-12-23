import { $, h, api, field, input, select, form, swap, toast } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const shrink = (file) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 900 / Math.max(img.width, img.height)); const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/jpeg', 0.72)) }; img.onerror = () => reject(new Error('That is not a picture')); img.src = URL.createObjectURL(file) })
const roof = () => h('div', { class: 'sky', 'aria-hidden': 'true' }, Array.from({ length: 18 }, (_, i) => h('i', { style: `left:${(i * 53) % 100}%; animation-delay:${(i % 7) * -.23}s` })), h('div', { class: 'house' }, h('b'), h('span')))
const tone = { new: 'warn', survey: 'warn', quoted: '', accepted: 'good', booked: 'good', done: 'good', declined: 'bad', expired: 'bad' }
const gallery = (photos) => photos.length > 0 && h('div', { class: 'gallery' }, photos.map((p) => h('figure', {}, h('img', { src: p.data, alt: `${p.kind} photo` }), h('figcaption', {}, p.kind))))
const quoteTable = (j, currency) => j.lines.length > 0 && h('table', {}, h('tbody', {}, j.lines.map((l) => h('tr', {}, h('td', {}, l.what), h('td', {}, money(l.amount, currency)))), h('tr', {}, h('td', {}, h('strong', {}, 'Total')), h('td', {}, h('strong', {}, money(j.total, currency))))))

async function site() {
  const f = await api('/public/firm')
  const box = h('div', {})
  const service = select('service', f.services.map((s) => [s.id, s.name]), f.services[0].id)
  box.append(form([field('What do you need?', service), field('What is happening?', h('textarea', { name: 'what', rows: 3, required: true })), h('label', { class: 'leak' }, input('leaking', { type: 'checkbox' }), 'Water is coming in now'), field('Address', input('address', { required: true })), field('Your name', input('name', { required: true })), field('Phone', input('phone', { type: 'tel', required: true })), field('Email', input('email', { type: 'email', required: true })), field('Photos, up to four', input('photos', { type: 'file', accept: 'image/*', multiple: true }))], 'Get a quote', async (v) => { const files = [...box.querySelector('input[type=file]').files].slice(0, 4); const r = await api('/public/jobs', 'POST', { ...v, leaking: !!v.leaking, photos: await Promise.all(files.map(shrink)) }); location.href = `/?job=${r.token}` }))
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('strong', {}, f.firm), h('a', { href: '#work' }, 'Work'), h('a', { href: '#how' }, 'How'), h('a', { href: '#quote' }, 'Quote'), h('a', { href: `tel:${f.phone}` }, f.phone)),
    h('main', {},
      h('section', { class: 'hero' }, roof(), h('div', {}, h('h1', {}, 'Dry rooms before the next storm'), h('p', {}, 'A family crew covering the valley, with photos of every job before and after so you can see what you paid for.'), h('a', { class: 'cta', href: '#quote' }, 'Get a quote'))),
      h('section', { id: 'work' }, h('h2', {}, 'What we do'), h('div', { class: 'tilts' }, f.services.map((s) => h('button', { class: 'tilt', onclick: () => { service.value = s.id; document.getElementById('quote').scrollIntoView({ behavior: 'smooth' }) } }, h('small', {}, s.type), h('strong', {}, s.name), h('span', {}, `from ${money(s.from, f.currency)}`))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Send photos', 'We survey the roof', 'Fixed price in writing'].map((s) => h('li', {}, s)))),
      h('section', { id: 'quote', class: 'card' }, h('h2', {}, 'Get a quote'), box),
      h('footer', {}, h('a', { href: '/?admin' }, 'Crew sign-in')))))
}

async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const answer = (accept) => guard(async () => { if (!confirm(accept ? `Accept ${money(j.total, j.currency)}?` : 'Decline this price?')) return; await jobPage(token, await api(`/public/job/${token}/answer`, 'POST', { accept })) })
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, j.firm), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, j.service), badge(j.stage, tone[j.stage])), h('p', {}, j.address), j.survey && h('p', { class: 'muted' }, `Survey ${j.survey}`), j.work && h('p', { class: 'muted' }, `Work ${j.work}`), quoteTable(j, j.currency), j.note && h('p', {}, j.note), j.stage === 'quoted' && [h('p', { class: 'muted' }, `This price holds until ${j.expires}.`), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: answer(true) }, 'Accept'), h('button', { onclick: answer(false) }, 'Decline'))], j.stage === 'expired' && h('p', {}, `The price ran out on ${j.expires}. Call ${j.phone} to renew it.`)), gallery(j.photos), h('p', { class: 'muted' }, 'Keep this page address to follow the job.')))
}

function quoteForm(j, state) {
  const rows = h('div', { class: 'stack' })
  const add = (what = '', amount = '') => rows.append(h('div', { class: 'row line' }, input('what', { value: what, placeholder: 'Work and materials', 'aria-label': 'Line' }), input('amount', { type: 'number', step: '0.01', value: amount, placeholder: 'Price', 'aria-label': 'Price' })))
  if (j.lines.length) j.lines.forEach((l) => add(l.what, l.amount / 100)); else add(j.service_name)
  return h('details', {}, h('summary', {}, j.lines.length ? 'Change the quote' : 'Write a quote'), form([rows, h('button', { type: 'button', onclick: () => add() }, 'Another line'), field('Note to the customer', input('note', { value: j.quote_note }))], 'Send fixed price', async (v) => { await api(`/jobs/${j.id}/quote`, 'POST', { note: v.note, lines: [...rows.querySelectorAll('.line')].map((r) => ({ what: r.children[0].value, amount: toCents(r.children[1].value) })).filter((l) => l.what && l.amount) }); await state.show() }))
}

function jobCard(j, state, d) {
  const post = (path, body) => guard(async () => { await api(`/jobs/${j.id}${path}`, 'POST', body); await state.show() })
  const date = input('date', { type: 'date', min: d.today, 'aria-label': 'Date' })
  const file = input('file', { type: 'file', accept: 'image/*', 'aria-label': 'Photo' })
  const photo = (kind) => guard(async () => { if (!file.files[0]) return toast('Choose a photo first'); await post('', { what: 'photo', kind, photo: await shrink(file.files[0]) })() })
  return h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${j.service_name} · ${j.address}`), h('span', { class: 'row' }, j.leaking ? badge('leaking', 'bad') : null, badge(j.stage, tone[j.stage]))), h('p', {}, j.what), h('p', { class: 'muted' }, `${j.name} · ${j.phone}${j.survey ? ` · survey ${j.survey}` : ''}${j.work ? ` · work ${j.work}` : ''}`), gallery(j.photos), quoteTable(j, d.currency),
    ['new', 'survey', 'accepted', 'booked'].includes(j.state) && h('div', { class: 'row' }, date, ['new', 'survey'].includes(j.state) ? h('button', { onclick: () => post('/survey', { date: date.value })() }, 'Book survey') : h('button', { onclick: () => post('', { what: 'schedule', date: date.value })() }, 'Book the work')),
    ['booked', 'accepted', 'survey'].includes(j.state) && h('div', { class: 'row' }, file, h('button', { onclick: photo('before') }, 'Add before'), h('button', { onclick: photo('after') }, 'Add after'), j.state === 'booked' && h('button', { class: 'primary', onclick: post('', { what: 'done' }) }, 'Job done')),
    state.me.role === 'owner' && ['new', 'survey', 'quoted'].includes(j.state) && quoteForm(j, state),
    !['done', 'declined'].includes(j.state) && h('button', { class: 'ghost', onclick: () => { if (confirm('Close this job?')) post('', { what: 'close' })() } }, 'Close'))
}

const admin = () => shell({ root, appName: 'Tindall Roofing', screens: {
  open: { label: 'Jobs', async render(state) { const d = await api('/board'); const open = d.jobs.filter((j) => !['done', 'declined'].includes(j.state)); return [head('Jobs'), open.map((j) => jobCard(j, state, d)), !open.length && h('p', { class: 'muted' }, 'Nothing open.')] } },
  done: { label: 'Finished', async render(state) { const d = await api('/board'); return [head('Finished'), d.jobs.filter((j) => ['done', 'declined'].includes(j.state)).map((j) => jobCard(j, state, d))] } },
  prices: { label: 'Services', async render(state) {
    const d = await api('/board'); const own = state.me.role === 'owner'
    return [head('Services'), h('div', { class: 'card' }, d.services.map((s) => h('div', { class: 'row between' }, `${s.name} · ${s.type} · from ${money(s.from_, d.currency)}`, own && h('button', { class: 'ghost', 'aria-label': `Remove ${s.name}`, onclick: guard(async () => { if (confirm(`Remove ${s.name}?`)) { await api(`/services/${s.id}`, 'DELETE'); await state.show() } }) }, 'Remove')))), own && h('div', { class: 'card' }, form([field('Name', input('name', { required: true })), field('Type', select('type', [['Repair', 'Repair'], ['Replacement', 'Replacement'], ['Survey', 'Survey']], 'Repair')), field('From price', input('from', { type: 'number', required: true }))], 'Save service', async (v) => { await api('/services', 'POST', { ...v, from: toCents(v.from) }); await state.show() }))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('job')) guard(() => jobPage(q.get('job')))()
else guard(site)()
