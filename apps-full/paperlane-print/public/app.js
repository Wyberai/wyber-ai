import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const sheets = () => h('div', { class: 'sheets', 'aria-hidden': 'true' }, ['#00a3d9', '#e6007e', '#ffd400', '#222'].map((c, i) => h('i', { style: `--i:${i};--c:${c}` })))
const STATE = { quote: 'waiting for your file', checking: 'we are checking it', fix: 'needs a new file', proof: 'your approval', printing: 'printing', ready: 'ready to collect', done: 'collected' }
const toBase64 = (file) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1]); r.onerror = fail; r.readAsDataURL(file) })

async function site() {
  const s = await api('/public/shop')
  const shown = h('output', { class: 'price', 'aria-live': 'polite' }, '…')
  const product = select('product', s.products.map((p) => [p, p])), quantity = input('quantity', { type: 'number', min: 1, max: 20000, value: 100 }), stock = select('stock', s.stocks.map((p) => [p, p]))
  const reprice = guard(async () => { if (!quantity.value) return; const r = await api('/public/price?' + new URLSearchParams({ product: product.value, quantity: quantity.value, stock: stock.value })); shown.textContent = money(r.total, r.currency) })
  for (const el of [product, quantity, stock]) el.addEventListener('input', reprice)
  swap(root, h('div', { class: 'site' },
    h('nav', { class: 'rail', 'aria-label': 'Sections' }, h('strong', {}, s.shop), h('a', { href: '#price' }, 'Price'), h('a', { href: '#make' }, 'What we print'), h('a', { href: '#how' }, 'How')),
    h('main', {},
      h('section', { class: 'stacked' }, sheets(), h('h1', {}, 'Short runs without the minimums'), h('p', {}, 'A high street print shop that checks your file by eye and tells you before it prints wrong.'), h('a', { class: 'cta', href: '#price' }, 'Get a price')),
      h('section', { id: 'price', class: 'card' }, h('h2', {}, 'Get a price'), form([h('div', { class: 'row' }, field('Print', product), field('How many', quantity), field('Paper', stock)), shown, field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Order at this price', async (v) => { const r = await api('/public/orders', 'POST', v); location.href = `/?order=${r.token}` })),
      h('section', { id: 'make' }, h('h2', {}, 'What we print'), h('ul', { class: 'rows' }, s.products.map((p, i) => h('li', {}, h('button', { onclick: () => { product.value = p; reprice(); document.getElementById('price').scrollIntoView({ behavior: 'smooth' }) } }, h('b', {}, String(i + 1).padStart(2, '0')), p))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['Upload your file', 'We proof it', 'Ready in three days'].map((x) => h('li', {}, x)))),
      h('footer', {}, h('a', { href: '/?admin' }, 'Shop sign-in')))))
  reprice()
}

async function orderPage(token, given) {
  const o = given ?? await api('/public/order/' + token)
  const post = async (body) => orderPage(token, await api('/public/order/' + token, 'POST', body))
  const pick = h('input', { type: 'file', accept: '.pdf,.png,.jpg', 'aria-label': 'Your file', required: true })
  swap(root, h('div', { class: 'narrow stack' }, h('h1', {}, o.shop), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, o.ref), badge(STATE[o.state], o.state === 'ready' || o.state === 'done' ? 'good' : o.state === 'fix' ? 'bad' : 'warn')), h('p', {}, `${o.quantity} ${o.product.toLowerCase()} on ${o.stock.toLowerCase()} paper`), h('p', { class: 'price' }, money(o.total, o.currency)), o.filename && h('p', { class: 'muted' }, o.filename), o.note && h('p', {}, `From the shop: ${o.note}`), o.due && o.state === 'printing' && h('p', {}, `Ready by ${day(o.due)}.`)),
    o.state === 'proof' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Print exactly as described? We cannot change it after this.')) await post({ what: 'approve' }) }) }, 'Approve and print'),
    ['quote', 'fix', 'checking'].includes(o.state) && h('form', { class: 'card stack', onsubmit: guard(async (e) => { e.preventDefault(); const f = pick.files[0]; if (!f) return; if (f.size > 5 * 1024 * 1024) throw new Error('Up to 5 MB'); await post({ what: 'file', filename: f.name, data: await toBase64(f) }) }) }, h('label', {}, 'PDF, PNG or JPG up to 5 MB', pick), h('button', { class: 'primary' }, 'Upload')), h('p', { class: 'muted' }, 'Pay when you collect.')))
}

async function download(j) {
  const f = await api(`/jobs/${j.id}/file`)
  const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))
  const a = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: f.type })), download: f.filename })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const admin = () => shell({ root, appName: 'Paperlane Print', screens: {
  jobs: { label: 'Jobs', async render(state) {
    const d = await api('/jobs')
    const post = (j, body) => guard(async () => { await api(`/jobs/${j.id}`, 'POST', body); await state.show() })
    return [head('Jobs'), d.jobs.map((j) => { const note = h('input', { 'aria-label': `Note for ${j.ref}`, placeholder: 'What you checked, or what is wrong' }); return h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, `${j.ref} · ${j.quantity} × ${j.product} · ${j.stock}`), badge(STATE[j.state], j.due && j.due < d.today && j.state === 'printing' ? 'bad' : 'warn')), h('p', { class: 'muted' }, `${j.name} · ${j.email} · ${money(j.total, d.currency)}${j.due ? ` · due ${day(j.due)}` : ''}`), j.filename && h('button', { class: 'ghost', onclick: guard(() => download(j)) }, `Open ${j.filename}`), j.state === 'checking' && [note, h('div', { class: 'row' }, h('button', { onclick: guard(async () => post(j, { what: 'proof', note: note.value })()) }, 'Send proof'), h('button', { onclick: guard(async () => post(j, { what: 'reject', note: note.value })()) }, 'Would print wrong'))], h('div', { class: 'row' }, j.state === 'printing' && h('button', { onclick: post(j, { what: 'ready' }) }, 'Ready'), ['printing', 'ready'].includes(j.state) && !j.paid && h('button', { onclick: post(j, { what: 'paid' }) }, 'Paid'), j.paid && badge('paid', 'good'), j.state === 'ready' && h('button', { onclick: post(j, { what: 'collected' }) }, 'Collected'))) }), !d.jobs.length && h('p', { class: 'muted' }, 'No jobs.')]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('order')) guard(() => orderPage(q.get('order')))()
else guard(site)()
