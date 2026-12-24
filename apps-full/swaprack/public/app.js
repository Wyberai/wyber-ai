import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, bars, adminCards, shell } from '/ui.js'

const root = $('#root')
const CATEGORIES = ['tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'accessories']
const CONDITIONS = ['new with tags', 'as new', 'good', 'well loved']
const opts = (l) => l.map((v) => [v, v])
const tag = (i, n, ...more) => h('article', { class: 'tag stack', style: `--c:${i.colour};--i:${n}` }, h('div', { class: 'swatch' }), h('b', {}, i.title), h('small', {}, `${i.size} · ${i.condition ?? i.state}`), i.name && h('small', {}, `${i.name}, ${i.area} · ${i.swaps} swaps`), ...more)

async function railPage() {
  const d = await api('/public/rail')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, d.club), h('p', {}, 'No money changes hands. Give one, get one.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Area', input('area', { required: true })))], 'Join the rack', async (v) => { const r = await api('/public/join', 'POST', v); location.search = '?me=' + r.token })), h('div', { class: 'rack' }, d.rail.map((i, n) => tag(i, n)), !d.rail.length && h('p', {}, 'The rail is empty. Be first.'))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const add = () => { const x = dialog('Put something on the rail', form([field('What is it?', input('title', { required: true })), h('div', { class: 'row' }, field('Category', select('category', opts(CATEGORIES), 'tops')), field('Size', input('size', { required: true })), field('Condition', select('condition', opts(CONDITIONS), 'good')), field('Colour', input('colour', { type: 'color', value: '#3f7a6b' }))), field('About', input('about'))], 'List it', async (v) => { await send({ action: 'list', ...v }); x.close() })) }
  const give = d.items.filter((i) => i.state === 'listed')
  const offer = (i) => () => { if (!give.length) return toast('List something of yours first', 'bad'); const x = dialog(`Offer a swap for ${i.title}`, form([field('I will give', select('give', give.map((g) => [g.id, `${g.title} (${g.size})`]), give[0].id))], 'Send offer', async (v) => { await send({ action: 'offer', want: i.id, give: v.give }); x.close() })) }
  const act = (o, action) => guard(() => send({ action, offer: o.id }))
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.club), h('h1', {}, `${d.name}, ${d.swaps} swaps`), h('h2', {}, 'Offers'), d.offers.map((o) => h('div', { class: 'card row' }, h('span', {}, o.sent ? `You offered ${o.give} for ${o.with}'s ${o.want}` : `${o.with} offers ${o.give} for your ${o.want}`), badge(o.state, o.state === 'done' ? 'good' : 'warn'), o.contact && h('small', {}, o.contact), o.state === 'open' && !o.sent && h('button', { class: 'primary', onclick: act(o, 'accept') }, 'Accept'), o.state === 'open' && !o.sent && h('button', { onclick: act(o, 'decline') }, 'Decline'), o.state === 'open' && o.sent && h('button', { onclick: act(o, 'withdraw') }, 'Withdraw'), o.state === 'agreed' && !o.confirmed && h('button', { class: 'primary', onclick: act(o, 'arrived') }, 'Mine arrived'), o.state === 'agreed' && h('button', { onclick: act(o, 'fell through') }, 'Fell through'))), !d.offers.length && h('p', {}, 'No offers yet.'), h('h2', {}, 'Your rail'), h('button', { class: 'primary', onclick: add }, 'List an item'), h('div', { class: 'rack' }, d.items.map((i, n) => tag(i, n, i.state === 'listed' && h('button', { onclick: guard(() => send({ action: 'take down', item: i.id })) }, 'Take down')))), h('h2', {}, 'Everyone else'), h('div', { class: 'rack' }, d.rail.map((i, n) => tag(i, n, h('button', { class: 'primary', onclick: offer(i) }, 'Offer a swap'), h('button', { onclick: guard(async () => { const why = prompt('What is wrong with this listing?'); if (why) { await send({ action: 'report', item: i.id, why }); toast('Thank you') } }) }, 'Report'))))))
}

const screens = {
  club: { label: 'Club', async render(state) {
    const d = await api('/club')
    const rule = (r, outcome) => guard(async () => { await api('/reports/' + r.id, 'POST', { outcome }); await state.show() })
    return [head('Club', h('a', { href: '/?rail', target: '_blank' }, 'Public rail')), h('div', { class: 'stats' }, stat('Members', d.members.length), stat('On the rail', d.listed), stat('Swaps done', d.done)), bars('On the rail by category', d.categories), h('h2', {}, 'Reports'), table(['Item', 'Owner', 'Why', ''], d.reports.map((r) => tr([r.title, r.owner, r.why, r.outcome ? badge(r.outcome) : h('div', { class: 'row' }, h('button', { class: 'primary', onclick: rule(r, 'removed') }, 'Remove'), h('button', { onclick: rule(r, 'kept') }, 'Keep'))])), 'Nothing reported.')]
  } },
  members: { label: 'Members', async render(state) {
    const d = await api('/club')
    return [head('Members'), table(['Name', 'Email', 'Area', 'Joined', 'Swaps', ''], d.members.map((m) => tr([m.name, m.email, m.area, m.joined, m.swaps, state.me.role === 'owner' ? h('button', { onclick: guard(async () => { await api(`/members/${m.id}/state`, 'POST', { state: m.state === 'ok' ? 'paused' : 'ok' }); await state.show() }) }, m.state === 'ok' ? 'Pause' : 'Restore') : badge(m.state)])), 'No members yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Club'), form([field('Name', input('club', { value: s.club, required: true }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Swaprack', screens, load: async () => { const s = await api('/settings'); return { title: s.club, ...s } } })
guard(() => (q.has('rail') ? railPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
