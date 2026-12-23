// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { today } = await api('/sailings')
    for (const [time, origin, destination] of [['09:00', 'Harbour Quay', 'Isle of Hale'], ['12:30', 'Isle of Hale', 'Harbour Quay'], ['17:15', 'Harbour Quay', 'Isle of Hale']]) await api('/sailings', 'POST', { date: today, time, origin, destination, seats: 24, lane: 6, adult: 800, child: 400, car: 2000, days: 1 })
    await api('/sailings', 'POST', { date: today, time: '23:59', origin: 'Harbour Quay', destination: 'Isle of Hale', seats: 24, lane: 6, adult: 800, child: 400, car: 2000 })
    const { sailings } = await api('/sailings')
    for (const [i, names] of [['Asha Rao', 'Ben Rao'], ['Cal Moss'], ['Dee Lund', 'Eli Lund', 'Fay Lund'], ['Gil Ward', 'Hana Ward'], ['Ivo Penn']].entries()) await api('/public/book', 'POST', { sailing: sailings.at(-1).id, names, children: 0, cars: i % 2 ? [] : [`SF 2${i} ABC`], email: 'x@example.test' }).catch(() => {})
  },
  screens: [['Sailings', '/', 'Isle of Hale']],
}
