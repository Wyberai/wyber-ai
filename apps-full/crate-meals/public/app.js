import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, money, adminCards, shell } from '/ui.js'

const root = $('#root')
const crate = () => h('div', { class: 'crate' }, ['🥕', '🍋', '🌶️', '🥬', '🧄'].map((e, i) => h('span', { style: `--i:${i}` }, e)), h('b'))
const kitCard = (k, ...more) => h('article', { class: 'card stack kit' }, h('span', { class: 'clock' }, `${k.minutes}`), h('h2', {}, k.name), h('small', {}, k.about), h('small', {}, k.ingredients.join(', ')), h('div', { class: 'row' }, k.vegetarian ? badge('veg', 'good') : null, badge(`contains ${k.allergens}`, 'warn')), ...more)

async function menuPage() {
  const d = await api('/public/menu')
  swap(root, h('div', { class: 'page stack' }, crate(), h('h1', {}, d.company), h('p', {}, `Everything in the box, on the table in minutes. ${money(d.portion, d.currency)} a portion.`), h('h2', {}, `Week of ${d.week} · choose by ${d.cutoff}`), h('div', { class: 'kits' }, d.kits.map((k) => kitCard(k))), !d.kits.length && h('p', {}, 'The next menu is being written.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Email', input('email', { type: 'email', required: true }))), field('Address', input('address', { required: true })), h('div', { class: 'row' }, field('People', input('people', { type: 'number', value: 2 })), field('Meals a week', input('meals', { type: 'number', value: 3, min: 2, max: 5 })), field('Avoid', input('avoid', { placeholder: 'e.g. sesame, fish' })), h('label', { class: 'row' }, input('vegetarian', { type: 'checkbox' }), 'Vegetarian'))], 'Subscribe', async (v) => { const r = await api('/public/subscribe', 'POST', { ...v, people: Number(v.people), meals: Number(v.meals), vegetarian: !!v.vegetarian }); location.search = '?me=' + r.token }))))
}
async function mePage(token, given) {
  const d = given ?? await api('/public/me/' + token)
  const send = async (body) => mePage(token, await api('/public/me/' + token, 'POST', body))
  const week = (w) => { const boxes = w.menu.map((k) => [k, k.suits ? h('input', { type: 'checkbox', checked: w.kits.includes(k.id) }) : null]); return h('section', { class: 'stack' }, h('div', { class: 'row' }, h('h2', {}, `Week of ${w.week}`), badge(w.skipped ? 'skipped' : w.chosen ? 'chosen' : 'our pick for you', w.skipped ? 'bad' : w.chosen ? 'good' : 'warn'), h('small', {}, `change by ${w.cutoff} · ${money(w.total, d.currency)}`)), h('div', { class: 'kits' }, boxes.map(([k, box]) => kitCard(k, box ? h('label', { class: 'row' }, box, 'In my box') : h('small', {}, 'Not for your diet')))), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: guard(async () => { await send({ action: 'choose', week: w.week, kits: boxes.filter(([, b]) => b?.checked).map(([k]) => k.id) }); toast('Saved') }) }, `Save ${d.meals} choices`), h('button', { onclick: guard(() => send({ action: 'choose', week: w.week, skip: true })) }, 'Skip this week'))) }
  swap(root, h('div', { class: 'page stack' }, h('p', {}, d.company), h('h1', {}, d.name), h('div', { class: 'row' }, badge(`${d.meals} meals for ${d.people} · ${d.state}`, d.state === 'active' ? 'good' : 'warn'), h('button', { onclick: guard(() => send({ action: d.state === 'active' ? 'pause' : 'resume' })) }, d.state === 'active' ? 'Pause' : 'Resume')), d.state === 'active' && d.weeks.filter((w) => w.menu.length).map(week), d.past.map((b) => h('section', { class: 'card stack' }, h('h2', {}, `Recipes, week of ${b.week}`), b.kits.map((k) => h('details', {}, h('summary', {}, k.name), h('p', {}, k.ingredients.join(', ')), h('p', {}, k.steps)))))))
}

const screens = {
  week: { label: 'Week', async render(state) {
    const d = await api('/kitchen' + (state.week ? '?week=' + state.week : ''))
    const when = input('week', { type: 'date', value: d.week })
    when.addEventListener('change', async () => { state.week = when.value; await state.show() })
    const live = d.kits.filter((k) => !k.retired)
    const boxes = live.map((k) => [k, h('input', { type: 'checkbox', checked: d.menu.includes(k.id), disabled: d.week < d.open })])
    const step = (b, s) => guard(async () => { await api('/boxes/' + b.sub, 'POST', { week: d.week, step: s }); await state.show() })
    return [head('Week', when, h('a', { href: '/?menu', target: '_blank' }, 'Menu page')), h('p', {}, `Week of ${d.week} · choices close ${d.cutoff}`), h('div', { class: 'card stack' }, h('h2', {}, 'On the menu'), h('div', { class: 'row' }, boxes.map(([k, b]) => h('label', { class: 'row' }, b, k.name))), d.week >= d.open && h('button', { class: 'primary', onclick: guard(async () => { await api('/weeks', 'POST', { week: d.week, kits: boxes.filter(([, b]) => b.checked).map(([k]) => k.id) }); toast('Menu saved'); await state.show() }) }, 'Save menu')), !d.locked && d.menu.length > 0 && h('button', { onclick: guard(async () => { const r = await api('/lock', 'POST', { week: d.week }); await state.show(); toast(`${r.made} box(es)${r.short.length ? `, short menu for ${r.short.join(', ')}` : ''}`) }) }, 'Lock the week'), d.locked && h('h2', {}, 'Boxes'), d.locked && table(['Who', 'Address', 'People', 'Kits', 'Total', ''], d.boxes.map((b) => tr([b.name, b.address, b.people, b.kits.map((k) => `${k.name} (${k.allergens})`).join('; '), money(b.total, d.currency), b.sent ? badge('sent', 'good') : h('button', { class: 'primary', onclick: step(b, b.packed ? 'sent' : 'packed') }, b.packed ? 'Sent' : 'Packed')])), ''), d.locked && h('h2', {}, 'Shopping list'), d.locked && table(['Ingredient', 'Amount'], d.shopping.map((s) => tr([s.item, `${s.qty} ${s.unit}`])), '')]
  } },
  kits: { label: 'Kits and people', async render(state) {
    const d = await api('/kitchen')
    return [head('Kits and people'), table(['Kit', 'Minutes', 'Allergens', 'Veg', ''], d.kits.map((k) => tr([k.name, k.minutes, k.allergens, k.vegetarian ? 'yes' : '', k.retired ? badge('retired', 'bad') : ''])), 'No kits.'), h('h2', {}, 'Subscribers'), table(['Name', 'Email', 'People', 'Meals', 'Diet', 'State'], d.subscribers.map((s) => tr([s.name, s.email, s.people, s.meals, [s.vegetarian ? 'veg' : '', s.avoid !== 'none' ? `no ${s.avoid}` : ''].filter(Boolean).join(', '), s.state])), 'No one yet.'), state.me.role === 'owner' && h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Kit', input('name', { required: true })), field('Minutes', input('minutes', { type: 'number', value: 15 })), field('Allergens', input('allergens')), h('label', { class: 'row' }, input('vegetarian', { type: 'checkbox' }), 'Veg'), h('label', { class: 'row' }, input('retired', { type: 'checkbox' }), 'Retired')), field('About', input('about', { required: true })), field('Ingredients per person, one a line as name:amount:unit', h('textarea', { name: 'ingredients', rows: 4, required: true })), field('Method', h('textarea', { name: 'steps', rows: 3, required: true }))], 'Add or update kit', async (v) => { await api('/kits', 'POST', { ...v, minutes: Number(v.minutes), vegetarian: !!v.vegetarian, retired: !!v.retired }); await state.show() }))]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    const s = state.data
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Company'), form([field('Name', input('company', { value: s.company, required: true })), h('div', { class: 'row' }, field('Price a portion, cents', input('portion', { type: 'number', value: s.portion })), field('Cut-off weekday (1 Monday to 7)', input('cutoffDay', { type: 'number', value: s.cutoffDay, min: 1, max: 7 })), field('Currency code', input('currency', { value: s.currency, maxlength: 3 })))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Crate Meals', screens, load: async () => { const s = await api('/settings'); return { title: s.company, ...s } } })
guard(() => (q.has('menu') ? menuPage() : q.has('me') ? mePage(q.get('me')) : app.show()))()
