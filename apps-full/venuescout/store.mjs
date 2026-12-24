// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/rooms')
    for (const [i, name] of ['Freddie Lomax', 'Amara Diallo', 'Sian Howells'].entries()) await api('/public/enquire', 'POST', { room: d.rooms[i].id, date: new Date(Date.parse(d.today + 'T12:00:00Z') + (10 + i * 4) * 864e5).toISOString().slice(0, 10), guests: 12, layout: 'seated', occasion: ['Birthday', 'Book launch', 'Wedding supper'][i], name, email: `v${i}@example.test` })
  },
  screens: [['Search', '/?find', 'Find the room for the night'], ['Bookings', '/', 'Freddie Lomax'], ['Rooms', 'Rooms', 'The Snug']],
}
