// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/house')
    const next = new Date(Date.parse(d.today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
    for (const [film, time, minutes, rating] of [['The Long Orchard', '14:00', 104, 'PG'], ['Night Ferry', '17:00', 118, '15'], ['Paper Satellites', '20:15', 96, '12A']]) await api('/shows', 'POST', { film, time, minutes, rating, date: next, screen: d.screens[0].id, price: 900 })
    const l = await api('/public/listing')
    for (const [i, seats] of [['B4', 'B5'], ['C1', 'C2', 'C3'], ['D7']].entries()) await api('/public/book', 'POST', { show: l.shows[1].id, seats, name: ['Ida', 'Jon', 'Kay'][i], email: 'x@example.test' })
  },
  screens: [['Now showing', '/?films', 'Night Ferry'], ['Programme', '/', 'Paper Satellites']],
}
