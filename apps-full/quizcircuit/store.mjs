// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const t = await api('/circuit')
    const wd = new Date(t.today + 'T12:00:00Z').getUTCDay()
    for (const [name, area, off, tables, theme] of [['The Lantern', 'Old Town', 0, 8, 'General knowledge'], ['Kettle Arms', 'Riverside', 1, 10, 'Music round night'], ['The Fox', 'North End', 3, 6, 'Film and TV']]) await api('/venues', 'POST', { name, area, weekday: (wd + off) % 7, time: '20:00', tables, fee: 200, theme })
    const c = await api('/circuit')
    const teams = []
    for (const [i, team] of ['Agatha Quiztie', 'Les Quizerables', 'Tequila Mockingbird', 'Quiz Akabusi', 'The Know Alls', 'Universally Challenged'].entries()) teams.push(await api('/public/register', 'POST', { team, email: `q${i}@example.test` }))
    for (const [i, x] of teams.entries()) await api('/public/team/' + x.token, 'POST', { action: 'book', venue: c.nights[0].venue, date: c.nights[0].date, people: 3 + (i % 3) })
    const d = await api('/circuit')
    const scores = Object.fromEntries(d.nights[0].sheet.slice(0, 5).map((s, i) => [s.id, 62 - i * 4]))
    await api(`/venues/${d.nights[0].venue}/scores`, 'POST', { date: d.nights[0].date, scores })
  },
  screens: [['Tonight', '/?nights', 'The Lantern'], ['Nights', '/', 'Agatha']],
}
