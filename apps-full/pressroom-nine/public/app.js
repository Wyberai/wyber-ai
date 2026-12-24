import { $, h, api, toast, dialog, field, input, select, form, swap } from '/kit.js'
import { guard, head, table, tr, badge, stat, downloadCsv, adminCards, shell } from '/ui.js'

const root = $('#root')
const STAGES = ['researching', 'sent', 'replied', 'covered']
const tone = { positive: 'good', neutral: '', negative: 'bad' }
const many = (n) => Intl.NumberFormat(undefined, { notation: 'compact' }).format(n)

const screens = {
  desk: { label: 'Desk', async render(state) {
    const d = await api('/desk')
    const post = async (path, body = {}) => { await api(path, 'POST', body); await state.show() }
    const open = (p) => () => { const x = dialog(`${p.name} · ${p.outlet}`, h('div', { class: 'stack' }, h('b', {}, p.headline), h('p', {}, p.angle), p.note && h('p', {}, 'They said: ' + p.note),
      p.stage === 'researching' && h('button', { class: 'primary', onclick: guard(async () => { x.close(); await post(`/pitches/${p.id}/send`) }) }, 'Send pitch'),
      p.stage === 'sent' && [p.followDue && h('button', { onclick: guard(async () => { x.close(); await post(`/pitches/${p.id}/chase`) }) }, 'Send one follow up'), form([field('Their reply', input('note', { required: true }))], 'Log reply', async (v) => { x.close(); await post(`/pitches/${p.id}/reply`, v) })],
      p.sent && form([field('Coverage headline', input('title', { required: true })), field('Link', input('url', { type: 'url', required: true })), h('div', { class: 'row' }, field('Date', input('date', { type: 'date', value: d.today, max: d.today })), field('Readers', input('reach', { type: 'number', value: 0 })), field('Tone', select('tone', [['positive', 'Positive'], ['neutral', 'Neutral'], ['negative', 'Negative']], 'positive')))], 'Log coverage', async (v) => { x.close(); await post(`/pitches/${p.id}/coverage`, { ...v, reach: Number(v.reach) }) }))) }
    const newStory = () => { const x = dialog('New story', form([field('Headline', input('headline', { required: true })), field('Release', h('textarea', { name: 'body', rows: 8, required: true })), field('Embargo until (optional)', input('embargo', { type: 'date' }))], 'Save', async (v) => { await api('/stories', 'POST', v); x.close(); await state.show() })) }
    const newPitch = () => { if (!d.stories.length || !d.journalists.length) return toast('Add a story and a journalist first', 'bad'); const x = dialog('New pitch', form([field('Story', select('story', d.stories.map((s) => [s.id, s.headline]), d.stories[0].id)), field('Journalist', select('journalist', d.journalists.filter((j) => !j.optout).map((j) => [j.id, `${j.name} · ${j.outlet} (${j.beat})`]), '')), field('Why it matters to them', h('textarea', { name: 'angle', rows: 3, required: true }))], 'Save draft', async (v) => { await api('/pitches', 'POST', v); x.close(); await state.show() })) }
    return [head('Desk', h('a', { href: '/?newsroom', target: '_blank' }, 'Newsroom'), h('button', { onclick: newStory }, 'New story'), h('button', { class: 'primary', onclick: newPitch }, 'New pitch')), h('div', { class: 'stats' }, stat('Pieces of coverage', d.totals.pieces), stat('Total readers', many(d.totals.reach)), stat('Reply rate', d.totals.replyRate == null ? '—' : d.totals.replyRate + '%')), h('div', { class: 'columns' }, STAGES.map((s) => h('section', { class: 'column' }, h('h2', {}, s), d.pitches.filter((p) => p.stage === s).map((p) => h('button', { class: 'clip', onclick: open(p) }, h('b', {}, p.name), h('small', {}, p.outlet), h('span', {}, p.headline), p.followDue && badge('follow up', 'warn'), p.embargo > d.today && badge('embargo ' + p.embargo.slice(5), 'bad'))))))]
  } },
  people: { label: 'Journalists', async render(state) {
    const d = await api('/desk')
    return [head('Journalists'), table(['Name', 'Outlet', 'Beat', 'This week', ''], d.journalists.map((j) => tr([j.name, j.outlet, j.beat, j.thisWeek, j.optout ? badge('opted out', 'bad') : h('a', { href: '/?stop=' + j.token, target: '_blank' }, 'Opt-out link')])), 'Nobody yet.'), h('div', { class: 'card' }, form([h('div', { class: 'row' }, field('Name', input('name', { required: true })), field('Outlet', input('outlet', { required: true })), field('Email', input('email', { type: 'email', required: true })), field('Beat', input('beat', { required: true })))], 'Add journalist', async (v) => { await api('/journalists', 'POST', v); await state.show() }))]
  } },
  coverage: { label: 'Coverage', async render() {
    const c = await api('/coverage')
    return [head('Coverage', h('button', { onclick: () => downloadCsv('coverage.csv', [['date', 'outlet', 'title', 'link', 'readers', 'tone'], ...c.rows.map((r) => [r.date, r.outlet, r.title, r.url, r.reach, r.tone])]) }, 'CSV')), h('div', { class: 'front' }, c.rows.map((r) => h('article', { class: 'card' }, h('small', {}, `${r.outlet} · ${r.date}`), h('h3', {}, h('a', { href: r.url, target: '_blank', rel: 'noreferrer' }, r.title)), h('div', { class: 'row' }, badge(r.tone, tone[r.tone]), h('span', {}, many(r.reach) + ' readers'), r.broke && badge('broke embargo', 'bad'))))), !c.rows.length && h('p', { class: 'muted' }, 'No coverage yet.')]
  } },
  settings: { label: 'Settings', owner: true, async render(state) {
    return [head('Settings'), h('div', { class: 'split' }, h('div', { class: 'card stack' }, h('h2', {}, 'Agency'), form([field('Name', input('agency', { value: state.data.agency, required: true })), field('Most pitches to one person a week', input('weekly', { type: 'number', value: state.data.weekly }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() })), await adminCards(state.show))]
  } },
}

async function stopPage(token) {
  swap(root, h('div', { class: 'page card stack' }, h('h1', {}, 'Stop these emails?'), h('button', { class: 'primary', onclick: guard(async () => { await api('/public/stop/' + token, 'POST', {}); swap(root, h('div', { class: 'page card' }, h('h1', {}, 'Done'), h('p', {}, 'You will not be pitched again.'))) }) }, 'Yes, stop')))
}
async function newsroom() {
  const n = await api('/public/newsroom')
  swap(root, h('div', { class: 'page stack' }, h('h1', {}, n.agency), n.stories.map((s) => h('article', { class: 'card' }, h('h2', {}, s.headline), h('p', { class: 'release' }, s.body))), !n.stories.length && h('p', {}, 'No releases yet.')))
}

const q = new URLSearchParams(location.search)
const app = shell({ root, appName: 'Pressroom Nine', screens, load: async () => { const s = await api('/settings'); return { title: s.agency, ...s } } })
guard(() => (q.has('stop') ? stopPage(q.get('stop')) : q.has('newsroom') ? newsroom() : app.show()))()
