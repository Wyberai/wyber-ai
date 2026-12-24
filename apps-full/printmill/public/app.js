import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, money, adminCards, shell } from '/ui.js'

const root = $('#root')
const tone = { open: 'good', 'rush only': 'warn', paused: 'bad', checking: 'warn', 'proof sent': 'warn', 'changes wanted': 'bad', approved: 'good', printing: 'warn', ready: 'good', collected: 'good', cancelled: 'bad' }
const press = () => h('div', { class: 'press' }, ['#00a9e0', '#e5007e', '#ffd500', '#1b1b1b'].map((c, i) => h('i', { style: `--c:${c};--i:${i}` })), h('b'))
const read = (file) => new Promise((ok, no) => { if (!file) return no(new Error('Choose a file')); if (file.size > 700000) return no(new Error('The file is too big: under 700 KB, or email it to us')); const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(file) })
const picker = () => h('input', { type: 'file', name: 'art', accept: 'image/png,image/jpeg' })

async function orderPage() {
  const d = await api('/public/products')
  const art = picker()
  const what = select('product', d.products.map((p) => [p.id, `${p.name} (${p.wide_mm}×${p.high_mm} mm)`]), d.products[0]?.id)
  const qtyBox = h('div')
  let qty
  const fill = () => { const p = d.products.find((x) => x.id === what.value); qty = select('qty', p.prices.map((x) => [String(x.qty), `${x.qty} for ${money(x.price, d.currency)}`]), String(p.prices[0].qty)); qtyBox.replaceChildren(field('Quantity', qty)) }
  what.addEventListener('change', fill)
  if (d.products.length) fill()
  swap(root, h('div', { class: 'page stack' }, press(), h('h1', {}, d.shop), h('p', {}, 'Upload, proof, collect. Nothing prints until you say so.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('What', what), qtyBox), field(`Artwork, PNG or JPEG, at least ${d.minDpi} dpi at print size`, art), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Notes', input('note')), h('label', { class: 'row' }, input('rush', { type: 'checkbox' }), 'Rush: one working day')], 'Send it', async (v) => { const r = await api('/public/job', 'POST', { product: what.value, qty: Number(qty.value), name: v.name, email: v.email, note: v.note, rush: !!v.rush, file: await read(art.files[0]) }); location.search = '?job=' + r.token }))))
}
async function jobPage(token, given) {
  const j = given ?? await api('/public/job/' + token)
  const send = async (body) => jobPage(token, await api('/public/job/' + token, 'POST', body))
  const open = ['checking', 'proof sent', 'changes wanted'].includes(j.state)
  const art = picker()
  swap(root, h('div', { class: 'page stack' }, press(), h('p', {}, j.shop), h('h1', {}, j.ref), h('div', { class: 'row' }, badge(j.state, tone[j.state]), j.due && h('b', {}, `ready ${j.due}`)), h('p', {}, `${j.qty} × ${j.product}, ${j.size} · ${money(j.total, j.currency)}${j.paid ? ' paid' : ''}`), h('figure', { class: 'proof' }, h('img', { src: j.src, alt: 'Your artwork' }), h('figcaption', {}, `Version ${j.version} · ${j.dpi} dpi`)), j.message && h('p', { class: 'card' }, j.message), j.state === 'proof sent' && h('div', { class: 'card stack' }, h('h2', {}, 'Check spelling, numbers and edges'), h('button', { class: 'primary', onclick: guard(() => send({ answer: 'approve' })) }, 'Approve for print'), form([field('Or tell us what to change', input('message', { required: true }))], 'Ask for changes', (v) => send({ answer: 'change', message: v.message }))), open && h('div', { class: 'card stack' }, field('Upload a new file', art), h('button', { onclick: guard(async () => send({ action: 'file', file: await read(art.files[0]) })) }, 'Replace artwork'), h('button', { onclick: guard(async () => { if (confirm('Cancel the job?')) await send({ action: 'cancel' }) }) }, 'Cancel job'))))
}

const screens = {
  press: { label: 'Press', async render(state) {
    const d = await api('/shop')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const see = (j) => guard(async () => { const f = await api(`/jobs/${j.id}/file`); dialog(`${j.ref}: ${j.size}, ${j.file.dpi} dpi`, h('img', { src: f.src, alt: 'Artwork', class: 'full' })) })
    const sendProof = (j) => () => { const x = dialog(`Proof for ${j.ref}`, form([field('Anything they should look at?', input('message'))], 'Send proof', async (v) => { await post(`/jobs/${j.id}/proof`, v); x.close() })) }
    return [head('Press', h('a', { href: '/?order', target: '_blank' }, 'Order page')), h('div', { class: 'jobs' }, d.jobs.map((j) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, h('h2', {}, j.ref), badge(j.late ? 'late' : j.state, j.late ? 'bad' : tone[j.state]), j.rush ? badge('rush', 'bad') : null), h('b', {}, `${j.qty} × ${j.productName}`), h('small', {}, `${j.name}, ${j.email}`), j.note && h('small', {}, j.note), j.message && h('small', {}, `Message: ${j.message}`), h('small', {}, `v${j.file.version} · ${j.file.dpi} dpi${j.file.dpi < d.goodDpi ? ' (soft: warn them)' : ''}${j.due ? ` · due ${j.due}` : ''}`), h('div', { class: 'row' }, h('button', { onclick: see(j) }, 'View file'), ['checking', 'changes wanted'].includes(j.state) && h('button', { class: 'primary', onclick: sendProof(j) }, 'Send proof'), ['approved', 'printing', 'ready'].includes(j.state) && h('button', { class: 'primary', onclick: guard(() => post(`/jobs/${j.id}/next`)) }, { approved: 'On press', printing: 'Ready', ready: 'Collected' }[j.state]), !j.paid && !['cancelled'].includes(j.state) && h('button', { onclick: guard(() => post(`/jobs/${j.id}/paid`)) }, `Paid ${money(j.total, d.currency)}`)))), !d.jobs.length && h('p', { class: 'muted' }, 'No jobs yet.'))]
  } },
  products: { label: 'Products', owner: true, async render(state) {
    const d = await api('/shop')
    return [head('Products'), table(['Product', 'Size', 'Prices', 'Days', 'State'], d.products.map((p) => tr([p.name, `${p.wide_mm}×${p.high_mm}`, p.prices.map((x) => `${x.qty}: ${money(x.price, d.currency)}`).join(' · '), p.days, badge(p.state, tone[p.state])])), ''), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Product', input('name', { required: true })), field('Width mm', input('wide_mm', { type: 'number', required: true })), field('Height mm', input('high_mm', { type: 'number', required: true }))), field('Prices as quantity:cents, commas', input('breaks', { required: true, placeholder: '100:2400, 250:3900' })), h('div', { class: 'row' }, field('Working days', input('days', { type: 'number', value: 3 })), field('Rush fee, cents', input('rush_fee', { type: 'number', value: 1500 })), field('State', select('state', ['open', 'rush only', 'paused'].map((v) => [v, v]), 'open')))], 'Add or update', async (v) => { await api('/products', 'POST', { ...v, wide_mm: Number(v.wide_mm), high_mm: Number(v.high_mm), days: Number(v.days), rush_fee: Number(v.rush_fee) }); toast('Saved'); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Shop'), form([field('Name', input('shop', { value: s.shop, required: true })), h('div', { class: 'row' }, field('Refuse under, dpi', input('minDpi', { type: 'number', value: s.minDpi })), field('Good from, dpi', input('goodDpi', { type: 'number', value: s.goodDpi })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Printmill', screens, load: async () => { const s = await api('/settings'); return { title: s.shop, ...s } } })
guard(() => (q.has('order') ? orderPage() : q.has('job') ? jobPage(q.get('job')) : app.show()))()
