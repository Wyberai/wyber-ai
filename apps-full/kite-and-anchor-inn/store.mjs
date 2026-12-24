// Sample activity and screens for the store pictures. Guests are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/inn')
    const add = (n) => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
    for (const [i, name, from, to] of [[0, 'H. Lindqvist', 0, 2], [1, 'J. Adeyemi', 3, 5], [2, 'P. Ross', 6, 9]]) {
      const rooms = await api(`/public/free?arrive=${add(from)}&leave=${add(to)}&guests=2`)
      await api('/public/stays', 'POST', { room: rooms[i].id, arrive: add(from), leave: add(to), guests: 2, name, phone: '07000 000000', email: `k${i}@example.test` })
    }
    const d = await api('/desk')
    for (const s of d.stays.slice(0, 2)) await api(`/stays/${s.id}`, 'POST', { what: 'confirm' })
  },
  screens: [['Site', '/', 'above a proper pub'], ['Desk', '/?admin', 'H. Lindqvist'], ['Rooms', 'Rooms', 'Attic suite']],
}
