// Sample activity and screens for the store pictures. Walkers are made up.
export default {
  async demo(api) {
    const d = await api('/hut')
    const x = new Date(d.today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 8)
    await api('/days', 'POST', { trip: 'Summit walk', date: x.toISOString().slice(0, 10), leader: d.me })
    const s = await api('/public/company')
    for (const [i, name] of ['Hana Brooks', 'Owen Price'].entries()) await api('/public/walkers', 'POST', { day: s.days[0].id, name, age: 30 + i, email: `c${i}@example.test`, phone: '07000 000000', contact: 'A friend, 07000 000001', medical: 'none' })
  },
  screens: [['Site', '/', 'someone who knows it'], ['Days', '/?admin', 'Summit walk']],
}
