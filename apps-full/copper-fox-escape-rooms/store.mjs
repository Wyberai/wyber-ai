// Sample activity and screens for the store pictures. Teams are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/venue')
    const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 5)
    const date = x.toISOString().slice(0, 10)
    for (const [i, team] of ['Quiz Night Refugees', 'The Lockpickers'].entries()) {
      const rooms = await api(`/public/slots?date=${date}&players=4`)
      await api('/public/games', 'POST', { date, players: 4, room: rooms[i].id, time: rooms[i].times[i], team, name: 'Jo', phone: '07000 000000', email: `j${i}@example.test` })
    }
  },
  screens: [['Site', '/', 'one locked study'], ['Games', '/?admin', 'Quiz Night Refugees'], ['Rooms', 'Rooms', 'Night Ferry']],
}
