// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/tuner')
    const x = new Date(today + 'T12:00:00Z')
    do x.setUTCDate(x.getUTCDate() + 1); while (x.getUTCDay() === 0)
    const date = x.toISOString().slice(0, 10)
    for (const [i, name, make] of [[0, 'Clara Ng', 'Yamaha'], [1, 'Ben Okafor', 'Bechstein']]) { const gaps = await api(`/public/gaps?date=${date}&service=Standard+tuning`); await api('/public/visits', 'POST', { name, make, kind: 'Upright', service: 'Standard tuning', date, start: gaps[0].start, address: '3 Cello Court', phone: '07000 000000', email: `m${i}@example.test` }) }
  },
  screens: [['Site', '/', 'before the recital'], ['Round', '/?admin', 'Clara Ng'], ['Pianos', 'Pianos', 'Bechstein']],
}
