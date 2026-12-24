import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, toCents, adminCards, shell } from '/ui.js'

const root = $('#root')
const tiffin = () => h('div', { class: 'tiffin' }, h('i'), h('b'), h('b'), h('b'))
const weekTable = (week) => table(['Day', 'On the menu'], week.map((w) => tr([w.date, w.dishes || 'to be decided'])), '')

async function plansPage() {
  const d = await api('/public/plans')
  const what = select('plan', d.plans.filter((p) => p.open).map((p) => [p.id, p.name]), d.plans.find((p) => p.open)?.id)
  swap(root, h('div', { class: 'page stack' }, tiffin(), h('h1', {}, d.kitchen), h('p', {}, `Home food on a monthly plan, delivered in steel tins to ${d.areas.join(', ')}.`), h('div', { class: 'plans' }, d.plans.map((p) => h('article', { class: 'card stack' }, h('h2', {}, p.name), h('p', {}, p.about), h('b', {}, `${money(p.price, d.currency)} for ${p.meals} meals`), badge(p.open ? 'open' : 'full', p.open ? 'good' : 'bad'), weekTable(p.week)))), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Plan', what), field('Start', input('starts', { type: 'date', value: d.first, min: d.first }))), h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Phone', input('phone', { required: true }))), h('div', { class: 'row' }, field('Area', select('area', d.areas.map((a) => [a, a]), d.areas[0])), field('Address', input('address', { required: true }))), field('Spice, allergies, door notes', input('notes'))], 'Join', async (v) => { const r = await api('/public/join', 'POST', { ...v, plan: what.value }); location.search = '?me=' + r.token }))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const from = input('from', { type: 'date', value: d.first, min: d.first }), to = input('to', { type: 'date', value: d.first, min: d.first })
  const send = guard(async (resume) => mePage(token, await api('/public/me/' + token, 'POST', { from: from.value, to: to.value, resume })))
  swap(root, h('div', { class: 'page stack' }, tiffin(), h('p', {}, d.kitchen), h('h1', {}, `${d.left} meals left`), h('p', {}, `${d.name} · ${d.plan} · starts ${d.starts}`), d.tins_out > 0 && badge(`${d.tins_out} tin(s) to give back`, 'warn'), d.ended ? badge('plan ended', 'bad') : h('div', { class: 'card stack' }, h('h2', {}, 'Away?'), h('small', {}, `Paused days are not charged. Change tomorrow before ${d.cutoff}.`), h('div', { class: 'row' }, field('From', from), field('To', to)), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => send(false) }, 'Pause these days'), h('button', { onclick: () => send(true) }, 'Bring them back')), d.paused.length > 0 && h('p', {}, `Paused: ${d.paused.join(', ')}`)), h('div', { class: 'card stack' }, h('h2', {}, 'This week'), weekTable(d.week)), h('div', { class: 'card stack' }, h('h2', {}, 'Recent'), table(['Day', ''], d.history.map((x) => tr([x.date, x.state])), 'Nothing delivered yet.'), d.payments.map((p) => h('small', {}, `${p.date}: ${money(p.amount, d.currency)} for ${p.meals} meals`)))))
}

const screens = {
  today: { label: 'Today', async render(state) {
    const d = await api('/kitchen' + (state.date ? '?date=' + state.date : ''))
    const when = input('date', { type: 'date', value: d.date })
    when.addEventListener('change', async () => { state.date = when.value; await state.show() })
    const drop = async (s, st, back) => { await api('/drops/' + s.id, 'POST', { state: st, tins_back: back }); await state.show() }
    const hand = (s) => () => { const n = input('tins', { type: 'number', value: s.tins_out > 0 ? 1 : 0, min: 0 }); const x = dialog(`${s.name}: delivered`, form([field('Empty tins collected', n)], 'Done', async () => { await drop(s, 'delivered', Number(n.value)); x.close() })) }
    const menu = (p) => () => { const dishes = input('dishes', { value: p.dishes, required: true }); const x = dialog(`${p.name}, ${d.date}`, form([field('Dishes', dishes)], 'Save', async () => { await api('/menus', 'POST', { date: d.date, plan: p.id, dishes: dishes.value }); x.close(); await state.show() })) }
    return [head('Today', when, h('a', { href: '/?plans', target: '_blank' }, 'Public page')), d.rest && badge('rest day', 'warn'), h('div', { class: 'plans' }, d.plans.map((p) => h('article', { class: 'card stack' }, stat(p.name, `${p.cook} to cook`), h('small', {}, p.dishes || 'No menu yet'), h('button', { onclick: menu(p) }, 'Menu')))), h('h2', {}, 'Route'), table(['Stop', 'Who', 'Address', 'Plan', 'Notes', 'Tins', ''], d.route.map((s) => tr([`${s.area} ${s.stop === 999 ? '' : s.stop}`, `${s.name}, ${s.phone}`, s.address, s.plan_name, s.notes, s.tins_out, d.date === d.today ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: hand(s) }, 'Delivered'), h('button', { onclick: guard(() => drop(s, 'not home', 0)) }, 'Not home')) : ''])), 'Nothing left to deliver.'), d.done.length > 0 && h('p', { class: 'muted' }, `Done: ${d.done.map((x) => `${x.name}${x.state === 'not home' ? ' (not home)' : ''}`).join(', ')}`)]
  } },
  people: { label: 'Subscribers', async render(state) {
    const d = await api('/kitchen')
    const boss = state.me.role === 'owner'
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const stop = (s) => () => { const n = input('stop', { type: 'number', value: s.stop === 999 ? 1 : s.stop, min: 1 }); const x = dialog(`Route order: ${s.name}`, form([field('Stop number in ' + s.area, n)], 'Save', async () => { await post(`/subs/${s.id}/stop`, { stop: Number(n.value) }); x.close() })) }
    return [head('Subscribers'), table(['Name', 'Area', 'Plan', 'Meals left', 'Tins out', ''], d.subs.map((s) => tr([`${s.name}, ${s.phone}`, s.area, s.plan_name, s.ended ? badge('ended', 'bad') : badge(String(s.left), s.left <= 3 ? 'warn' : 'good'), s.tins_out, !s.ended && h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(() => post(`/subs/${s.id}/pay`)) }, 'Paid a plan'), h('button', { onclick: stop(s) }, 'Stop no.'), h('button', { onclick: guard(async () => { if (confirm('End this plan?')) await post(`/subs/${s.id}/end`) }) }, 'End'))])), 'No one yet.'), boss && h('h2', {}, 'Plans'), boss && table(['Plan', 'Meals', 'Price', 'Subscribers', 'Places'], d.plans.map((p) => tr([p.name, p.meals, money(p.price, d.currency), p.subscribers, p.capacity])), ''), boss && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Plan', input('name', { required: true })), field('Meals', input('meals', { type: 'number', value: 24 })), field('Price', input('price', { type: 'number', step: '0.01', required: true })), field('Places', input('capacity', { type: 'number', value: 30 })), h('label', { class: 'row' }, input('off', { type: 'checkbox' }), 'Not offered')), field('About', input('about', { required: true }))], 'Add or update plan', (v) => post('/plans', { ...v, meals: Number(v.meals), price: toCents(v.price), capacity: Number(v.capacity), off: !!v.off })))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Kitchen'), form([field('Name', input('kitchen', { value: s.kitchen, required: true })), field('Areas, comma separated', input('areas', { value: s.areas })), h('div', { class: 'row' }, field('Changes close at', input('cutoff', { type: 'time', value: s.cutoff })), field('Rest day (0 Sunday)', input('restDay', { value: s.restDay })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Tiffin Route', screens, load: async () => { const s = await api('/settings'); return { title: s.kitchen, ...s } } })
guard(() => (q.has('plans') ? plansPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
