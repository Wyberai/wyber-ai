// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const people = []
    for (const name of ['Hana Webb', 'Iggy Pratt', 'Jun Ali', 'Kira Novak']) people.push(await api('/public/join', 'POST', { name, email: name.split(' ')[0] + '@example.test' }))
    const probe = await api('/circle')
    const at = (n) => new Date(Date.parse(probe.today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    for (const [i, [title, about, place, n]] of [['Sharpening chisels', 'Stones, angles and a sharp edge to take home.', 'Shed 4', 5], ['Sourdough, start to loaf', 'Feed, fold, shape. Take a starter.', 'Church kitchen', 9], ['Fix your own zip', 'Sliders, stops and when to give up.', 'Library', 12]].entries()) await api('/public/me/' + people[i].token, 'POST', { action: 'propose', title, about, place, bring: i === 0 ? 'A blunt chisel' : '', date: at(n), time: '19:00', places: 4 })
    const c = await api('/circle')
    for (const w of c.workshops) await api(`/workshops/${w.id}/approve`, 'POST', {})
    for (const w of c.workshops) for (const p of people) await api('/public/me/' + p.token, 'POST', { action: 'book', workshop: w.id }).catch(() => {})
  },
  screens: [['Evenings', '/?nights', 'Sourdough'], ['Admin', '/', 'Fix your own zip']],
}
