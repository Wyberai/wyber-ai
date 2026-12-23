import { $, h, api, field, input, form, toast } from '/kit.js'
import { guard, badge, stat, bars, downloadCsv } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const lanterns = (n) => h('div', { class: 'lanterns' }, [0, 1, 2].map((i) => h('span', { class: i < n ? 'lit' : '' }, '🏮')))

const tabs = {
  tonight: { label: 'Tonight', icon: '🏮', async render(state) {
    const d = await api('/journal'), t = d.tonight
    const areas = d.prompts.map((p, i) => h('textarea', { name: 't' + i, rows: 2, maxlength: 280, placeholder: p, 'aria-label': p }, t?.things[i] ?? ''))
    return [lanterns(t ? t.things.filter(Boolean).length : 0), sheet(t && t.stage !== 'draft' ? 'Three good things, done' : 'Three good things', form([...areas, field('Who was in it? Names, commas', input('who', { value: t?.who ?? '' }))], 'Save', async (v) => { const things = [v.t0, v.t1, v.t2]; await send('/nights', 'POST', { things, who: v.who }); toast(things.every((x) => x.trim()) ? 'Goodnight' : 'Draft saved'); await state.show() })), d.lookBack && sheet(`From ${d.lookBack.date}`, h('ul', {}, d.lookBack.things.filter(Boolean).map((x) => h('li', {}, x))))]
  } },
  back: { label: 'Back', icon: '📖', async render(state) {
    const d = await api('/journal')
    return [h('div', { class: 'stats' }, stat('Nights', d.total), stat('In a row', d.streak)), ...d.nights.map((n) => sheet('', h('div', { class: 'row between' }, h('strong', {}, n.date), badge(n.stage, n.stage === 'kept' ? 'good' : n.stage === 'draft' ? 'warn' : '')), h('ul', {}, n.things.filter(Boolean).map((x) => h('li', {}, x))), h('div', { class: 'row' }, n.stage !== 'draft' && h('button', { onclick: guard(async () => { await api(`/nights/${n.id}/keep`, 'POST', {}); await state.show() }) }, n.stage === 'kept' ? 'Unkeep' : 'Keep this one'), h('button', { class: 'ghost', onclick: guard(async () => { if (confirm('Delete this night?')) { await api(`/nights/${n.id}`, 'DELETE'); await state.show() } }) }, 'Delete')))), d.people.length > 0 && bars('Who keeps turning up', d.people), h('button', { onclick: guard(async () => downloadCsv('good-things.csv', (await api('/export')).rows)) }, 'Download my journal')]
  } },
}

phone({ root: $('#root'), appName: 'Thankful Three', tabs }).show()
