// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    for (const [i, name, service] of [[0, 'Beth Larsen', 'First consultation'], [1, 'Kwame Boateng', 'Sports fuelling']]) {
      const r = await api('/public/clients', 'POST', { name, service, adult: true, goal: 'Stop the afternoon slump.', health: 'none', phone: '07000 000000', email: `n${i}@example.test` })
      await api(`/public/diary/${r.token}`, 'POST', { what: 'meal', meal: 'Lunch', ate: 'Cheese sandwich at the desk', feel: 2 })
    }
  },
  screens: [['Site', '/', 'fits your week'], ['Clients', '/?admin', 'Beth Larsen']],
}
