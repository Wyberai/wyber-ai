// Sample activity and screens for the store pictures. Walkers are made up.
export default {
  async demo(api) {
    const d = await api('/public/walks')
    for (const [i, name] of [[0, 'The Lindqvists'], [1, 'P. Raman'], [2, 'D. Okoye']]) await api('/public/tickets', 'POST', { walk: d.walks[i].id, date: d.walks[i].dates[0].date, adults: 2, children: i ? 0 : 2, name, email: `w${i}@example.test` })
  },
  screens: [['Site', '/', 'lives in it'], ['Fountain', '/?admin', 'Food alleys'], ['Walks', 'Walks', 'Brewery route']],
}
