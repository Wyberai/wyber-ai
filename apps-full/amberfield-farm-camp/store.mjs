// Sample activity and screens for the store pictures. Guests are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/farm')
    const add = (n) => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
    for (const [i, name] of ['The Haddon family', 'J. Sato'].entries()) {
      const list = await api(`/public/free?arrive=${add(0)}&leave=${add(3)}&party=2`)
      const { token } = await api('/public/bookings', 'POST', { kind: list[i].id, arrive: add(0), leave: add(3), adults: 2, children: 0, name, phone: '07000 000000', email: `v${i}@example.test` })
      await api('/public/stay/' + token, 'POST', { what: 'round', date: add(1), people: 2, wellies: 'UK 5, UK 9' })
    }
  },
  screens: [['Site', '/', 'before breakfast'], ['Round', '/?admin', 'UK 5'], ['Guests', 'Guests', 'J. Sato']],
}
