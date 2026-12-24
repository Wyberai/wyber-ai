import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

async function site() {
  const s = await api('/public/studio')
  const out = h('p', { class: 'figure', 'aria-live': 'polite' })
  const langs = s.langs.map((l) => [l, l])
  const work = [['Birth certificate', 'Certified'], ['Diploma', 'Certified'], ['Contract', 'Certified'], ['Website', 'Creative'], ['Manual', 'Business'], ['Menu', 'Business'], ['Subtitles', 'Creative'], ['Interpreting visit', 'ring us']]
  const up = form([h('div', { class: 'row' }, field('Service', select('service', Object.keys(s.services).map((k) => [k, k]))), field('From', select('src', langs, 'French')), field('Into', select('dst', langs, 'English'))), field('What is it', input('title', { required: true })), field('Paste the text', h('textarea', { name: 'body', rows: 6, required: true })), h('button', { type: 'button', class: 'ghost', onclick: guard(async () => { const q = await api('/public/price', 'POST', Object.fromEntries(new FormData(up))); out.textContent = `${q.words} words · ${money(q.price, s.currency)} · by ${day(q.due)}` }) }, 'Price it'), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send the document', async (v) => { const r = await api('/public/docs', 'POST', v); location.href = `/?doc=${r.token}` })
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.studio), h('a', { href: '#what' }, 'What'), h('a', { href: '#how' }, 'How'), h('a', { href: '#send' }, 'Send')),
    h('main', {},
      h('section', { class: 'split' }, h('div', {}, h('h1', {}, 'Meaning kept, not just words'), h('p', {}, 'Translators working into their mother tongue, with a second reader on everything official.'), h('a', { class: 'cta', href: '#send' }, 'Send a document')), h('button', { class: 'leaf', 'aria-label': 'Turn the page', onclick: (e) => e.currentTarget.classList.toggle('turned') }, h('span', {}, 'Le sens, pas seulement les mots.'), h('span', { class: 'back' }, 'The meaning, not only the words.'))),
      h('section', { id: 'what' }, h('h2', {}, 'What we translate'), h('ul', { class: 'rows' }, work.map(([t, k]) => h('li', {}, h('a', { href: '#send' }, h('strong', {}, t), h('span', {}, k)))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Upload for a quote', 'Native translator', 'Second reader check'].map((x) => h('li', {}, x)))),
      h('section', { id: 'send', class: 'card' }, h('h2', {}, 'Upload for a quote'), up, out),
      h('footer', {}, h('a', { href: '/?admin' }, 'Studio sign-in')))))
}

async function docPage(token, given) {
  const d = given ?? await api('/public/doc/' + token)
  const post = async (body) => docPage(token, await api('/public/doc/' + token, 'POST', body))
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, d.studio), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, `${d.ref} · ${d.title}`), badge({ quoted: 'quote', accepted: 'accepted', translating: 'with the translator', reading: 'with the second reader', checked: 'checked', delivered: 'ready', approved: 'finished' }[d.state], 'good')), h('p', {}, `${d.src} into ${d.dst} · ${d.service} · ${d.words} words`), h('p', { class: 'figure' }, money(d.price, d.currency)), h('p', {}, `Expected ${day(d.due)} · ${d.paid ? 'paid' : 'payable before delivery'}`), d.state === 'quoted' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'accept' })) }, 'Accept the quote')),
    d.translation && h('div', { class: 'card stack' }, h('h2', {}, 'Your translation'), h('p', { class: 'work' }, d.translation), h('p', { class: 'muted' }, `Translated by ${d.translator}${d.secondReader ? ', checked by a second reader' : ''}`), h('div', { class: 'row' }, h('button', { onclick: guard(async () => { await navigator.clipboard.writeText(d.translation) }) }, 'Copy'), h('button', { onclick: () => print() }, 'Print'), d.state === 'delivered' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'approve' })) }, 'All good')), d.state === 'delivered' && form([field('Or query something', input('note', { required: true }))], 'Send it back', (v) => post({ what: 'query', ...v })))))
}

function card(x, state, d) {
  const post = async (body) => { await api(`/docs/${x.id}`, 'POST', body); await state.show() }
  const who = (name, list) => select(name, [['', 'choose'], ...list.map((l) => [l.id, l.name])])
  return h('details', { class: 'card', open: state.open === x.id, ontoggle: (e) => { if (e.target.open) state.open = x.id } }, h('summary', {}, `${x.ref} · ${x.title} · ${x.src} to ${x.dst} `, badge(x.state, 'warn'), x.late ? badge('late', 'bad') : null), h('p', { class: 'muted' }, `${x.name} · ${x.email} · ${x.service} · ${x.words} words · ${money(x.price, d.currency)} · due ${day(x.due)}${x.paid ? ' · paid' : ''}`), h('p', { class: 'work' }, x.body), x.feedback && h('p', { class: 'error' }, `Client: ${x.feedback}`), x.readnote && h('p', {}, `Reader: ${x.readnote}`),
    ['accepted', 'translating'].includes(x.state) && (x.can.length ? form([field('Translator', who('translator', x.can)), x.needsReader && field('Second reader', who('reader', x.readers))], 'Assign', (v) => post({ what: 'assign', ...v })) : h('p', { class: 'error' }, `Nobody on the books writes ${x.dst} and reads ${x.src}.`)),
    x.state === 'translating' && form([field('Translation', h('textarea', { name: 'work', rows: 6, required: true }, x.work))], 'Save translation', (v) => post({ what: 'translate', ...v })),
    x.state === 'reading' && [form([field('Checked text', h('textarea', { name: 'work', rows: 6 }, x.work)), field('Note', input('note'))], 'Pass it', (v) => post({ what: 'read', pass: true, ...v })), form([field('What needs fixing', input('note', { required: true }))], 'Send back', (v) => post({ what: 'read', pass: false, ...v }))],
    h('div', { class: 'row' }, !x.paid && x.state !== 'quoted' && h('button', { onclick: guard(() => post({ what: 'paid' })) }, `Paid: ${x.name}`), x.state === 'checked' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'deliver' })) }, 'Deliver')))
}

const admin = () => shell({ root, appName: 'Vellum Translation', screens: {
  documents: { label: 'Documents', async render(state) { const d = await api('/desk'); return [head('Documents'), d.docs.map((x) => card(x, state, d)), !d.docs.length && h('p', { class: 'muted' }, 'No documents yet.')] } },
  people: { label: 'Translators', async render(state) {
    const d = await api('/desk')
    const boxes = d.langs.map((l) => [l, h('input', { type: 'checkbox' })])
    return [head('Translators'), d.linguists.map((l) => h('div', { class: 'card row between' }, `${l.name} · writes ${l.tongue} · reads ${l.fromlangs.split(',').join(', ')}`, h('button', { class: 'ghost', onclick: guard(async () => { if (confirm(`Remove ${l.name}?`)) { await api(`/linguists/${l.id}/remove`, 'POST', {}); await state.show() } }) }, `Remove ${l.name}`))), h('div', { class: 'card' }, form([field('Name', input('name', { required: true })), field('Mother tongue', select('tongue', d.langs.map((l) => [l, l]))), h('fieldset', {}, h('legend', {}, 'Reads'), boxes.map(([l, b]) => h('label', { class: 'row' }, b, l)))], 'Add translator', async (v) => { await api('/linguists', 'POST', { ...v, from: boxes.filter(([, b]) => b.checked).map(([l]) => l) }); await state.show() }))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('doc')) guard(() => docPage(q.get('doc')))()
else guard(site)()
