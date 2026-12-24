// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const c = await api('/public/cafe?people=3')
    const d = new Date(Date.parse(c.today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
    const next = await api(`/public/cafe?people=3&date=${d}`)
    for (const [i, name] of ['Sol Marek', 'Ivy Chen', 'Theo Banks'].entries()) await api('/public/book', 'POST', { date: d, slot: next.times[i].slot, people: 3, name, email: `b${i}@example.test`, game: next.times[i].games[i % 2] ?? '' })
  },
  screens: [['Booking', '/?cafe', 'Harbour Traders'], ['Shelf', '/', 'Floor']],
}
