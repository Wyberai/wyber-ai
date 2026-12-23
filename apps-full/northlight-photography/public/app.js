import { $, h, api, field, input, select, form, swap } from '/kit.js'
import { guard, head, badge, money, toCents, shell, adminCards } from '/ui.js'

const root = $('#root')
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
const stateName = { enquiry: 'enquiry', quoted: 'quoted', booked: 'booked', gallery: 'choosing', chosen: 'chosen' }
const aperture = () => h('div', { class: 'aperture', 'aria-hidden': 'true' }, Array.from({ length: 8 }, (_, i) => h('i', { style: `--i:${i}` })), h('b'))

async function site() {
  const s = await api('/public/studio')
  const pick = select('session', s.sessions.map((x) => [x.id, x.name]), s.sessions[0].id)
  const date = input('date', { type: 'date', min: s.today, required: true }), half = h('select', { name: 'half', 'aria-label': 'Time of day' })
  const load = guard(async () => { if (!date.value) return; const r = await api(`/public/free?session=${pick.value}&date=${date.value}`); half.replaceChildren(...(r.halves.length ? r.halves.map((x) => h('option', { value: x }, x)) : [h('option', { value: '' }, 'Already booked')])) })
  pick.addEventListener('change', load); date.addEventListener('change', load)
  swap(root, h('div', { class: 'site' },
    h('aside', {}, h('a', { href: '#work' }, 'Sessions'), h('a', { href: '#how' }, 'Process'), h('a', { href: '#ask' }, 'Enquire')),
    h('main', {},
      h('section', { class: 'giant' }, h('p', { class: 'eyebrow' }, s.studio), h('h1', {}, 'Pictures where nobody is saying cheese'), h('div', { class: 'row between' }, h('p', {}, 'One photographer with a calm manner and a van full of lights who works mostly where you already are.'), aperture()), h('a', { class: 'cta', href: '#ask' }, 'Enquire about a date')),
      h('section', { id: 'work' }, h('h2', {}, 'Sessions'), h('div', { class: 'grid' }, s.sessions.map((x, i) => h('button', { class: 'block', style: `--i:${i}`, onclick: () => { pick.value = x.id; load(); document.getElementById('ask').scrollIntoView({ behavior: 'smooth' }) } }, h('small', {}, x.kind), h('strong', {}, x.name), h('span', {}, `from ${money(x.price, s.currency)} · ${x.picks} pictures`))))),
      h('section', { id: 'how' }, h('h2', {}, 'How it goes'), h('ol', { class: 'steps' }, ['A short chat', 'The shoot', 'Gallery within two weeks'].map((x) => h('li', {}, x)))),
      h('section', { id: 'ask', class: 'card' }, h('h2', {}, 'Enquire about a date'), form([field('Session', pick), h('div', { class: 'row two' }, field('Date', date), field('Time of day', half)), field('Where', input('place', { required: true, placeholder: 'Your home, your shop, the park' })), field('Anything I should know', input('about')), field('Your name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))], 'Send enquiry', async (v) => { if (!v.half) throw new Error('Pick a date with a free time'); const r = await api('/public/shoots', 'POST', v); location.href = `/?shoot=${r.token}` })),
      h('footer', {}, h('a', { href: '/?admin' }, 'Studio sign-in')))))
}

async function shootPage(token, given) {
  const s = given ?? await api('/public/shoot/' + token)
  const post = async (body) => shootPage(token, await api('/public/shoot/' + token, 'POST', body))
  const favs = s.frames.filter((f) => f.fav).length
  swap(root, h('div', { class: s.frames.length ? 'wide stack' : 'narrow stack' }, h('h1', {}, s.studio), h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, s.session), badge(stateName[s.state] ?? s.state, s.state === 'declined' ? 'bad' : 'good')), h('p', {}, `${day(s.date)} · ${s.half} · ${s.place}`), s.price !== null && h('p', { class: 'figure' }, money(s.price, s.currency)), s.state === 'enquiry' && h('p', {}, 'I will send a price soon. The date is not yours until you accept it.'), s.state === 'quoted' && h('button', { class: 'primary', onclick: guard(() => post({ what: 'accept' })) }, `Accept and book (${s.picks} pictures)`), s.state === 'booked' && h('p', {}, 'Booked. Your gallery appears here afterwards.'), s.state === 'chosen' && h('p', {}, `You chose ${favs}. I will finish those.`)),
    s.frames.length > 0 && h('div', { class: 'stack' }, h('div', { class: 'row between bar' }, h('strong', {}, `${favs} of ${s.picks} picked`), s.state === 'gallery' && h('button', { class: 'primary', onclick: guard(async () => { if (confirm('Send your choice?')) await post({ what: 'done' }) }) }, 'Send my choice')), h('div', { class: 'proofs' }, s.frames.map((f) => h('button', { class: f.fav ? 'proof on' : 'proof', 'aria-pressed': String(!!f.fav), 'aria-label': `Picture ${f.n}`, disabled: s.state !== 'gallery', onclick: guard(() => post({ what: 'fav', frame: f.id })) }, h('img', { src: f.data, alt: '', loading: 'lazy' }), h('span', {}, `${f.fav ? '♥ ' : ''}${f.n}`))))), h('p', { class: 'muted' }, 'This address is your private gallery.')))
}

// Shrink in the browser so the server only ever stores small proofs.
const shrink = async (file) => { const img = await createImageBitmap(file); const k = Math.min(1, 1100 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.78) }

const admin = () => shell({ root, appName: 'Northlight Photography', screens: {
  diary: { label: 'Shoots', async render(state) {
    const d = await api('/shoots')
    const own = state.me.role === 'owner'
    const post = (sid, body) => guard(async () => { await api(`/shoots/${sid}`, 'POST', body); await state.show() })
    return [head('Shoots'), d.shoots.map((s) => h('details', { class: 'card stack', open: state.open === s.id, ontoggle: (e) => { if (e.target.open) state.open = s.id } }, h('summary', {}, `${day(s.date)} · ${s.half} · ${s.name} · ${s.session_name} `, badge(stateName[s.state], s.state === 'enquiry' ? 'warn' : 'good')), h('p', { class: 'muted' }, `${s.place} · ${s.email}`), s.about && h('p', {}, s.about), own && ['enquiry', 'quoted'].includes(s.state) && form([h('div', { class: 'row' }, field('Price', input('price', { type: 'number', required: true, value: (s.price ?? s.list) / 100 })), field('Pictures included', input('picks', { type: 'number', value: s.picks })))], 'Send quote', async (v) => post(s.id, { what: 'quote', price: toCents(v.price), picks: v.picks })()), s.state === 'booked' && [h('p', {}, `${s.frames} pictures added`), h('input', { type: 'file', accept: 'image/*', multiple: true, 'aria-label': 'Add proofs', onchange: guard(async (e) => { for (const f of e.target.files) await api(`/shoots/${s.id}/frames`, 'POST', { data: await shrink(f) }); await state.show() }) }), own && h('button', { class: 'primary', onclick: post(s.id, { what: 'deliver' }) }, 'Send gallery')], ['gallery', 'chosen'].includes(s.state) && [h('p', {}, `${s.favs} of ${s.picks} picked`), h('button', { onclick: guard(async () => { const g = await api(`/shoots/${s.id}`); const names = g.frames.filter((f) => f.fav).map((f) => f.n).join(', '); alert(names ? `Chosen: ${names}` : 'Nothing picked yet') }) }, 'Which ones?'), own && s.state === 'chosen' && h('button', { class: 'ghost', onclick: post(s.id, { what: 'reopen' }) }, 'Reopen')], own && ['enquiry', 'quoted', 'booked'].includes(s.state) && h('button', { class: 'ghost', onclick: () => { if (confirm('Decline or cancel?')) post(s.id, { what: 'decline' })() } }, 'Decline'))), !d.shoots.length && h('p', { class: 'muted' }, 'No enquiries yet.')]
  } },
  rates: { label: 'Rates', owner: true, async render(state) {
    const s = await api('/public/studio')
    return [head('Rates'), s.sessions.map((x) => h('details', { class: 'card' }, h('summary', {}, `${x.name} · ${money(x.price, s.currency)} · ${x.picks} pictures`), form([field('Price', input('price', { type: 'number', value: x.price / 100 })), field('Pictures included', input('picks', { type: 'number', value: x.picks }))], 'Save', async (v) => { await api(`/sessions/${x.id}`, 'POST', { price: toCents(v.price), picks: v.picks }); await state.show() })))]
  } },
  settings: { label: 'Admin', owner: true, async render(state) { return [head('Admin'), ...await adminCards(state.show)] } },
} }).show()

const q = new URLSearchParams(location.search)
if (q.has('admin')) admin()
else if (q.has('shoot')) guard(() => shootPage(q.get('shoot')))()
else guard(site)()
