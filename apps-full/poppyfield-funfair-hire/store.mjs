// Sample activity and screens for the store pictures. Groups are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/company')
    const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 30)
    for (const [i, name, group, items] of [[0, 'Lorna Finch', 'Elm Park Primary', { 'Coconut shy': 1, 'Bouncy castle': 1 }], [1, 'Raj Mehta', 'Upper Lea Village Fete', { 'Hook a duck': 2 }]]) await api('/public/bookings', 'POST', { name, group, items, date: x.toISOString().slice(0, 10), hours: 4, ground: 'Grass', postcode: 'AB1 2CD', phone: '07000 000000', email: `p${i}@example.test` })
  },
  screens: [['Site', '/', 'sorted in one call'], ['Fetes', '/?admin', 'Elm Park Primary'], ['Stock', 'Stock', 'Swing boats']],
}
