// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/rooms')
    for (const [i, [name, purpose, start, hours, people]] of [['Ola Nowak', 'Toddler dance class', 9, 2, 25], ['Kit Morgan', 'Residents meeting', 18, 3, 24], ['Sana Ali', 'Birthday tea', 13, 4, 30]].entries()) await api('/public/request', 'POST', { room: d.rooms[i % 2].id, date: d.date, start, hours, people, name, email: `h${i}@example.test`, purpose })
  },
  screens: [['Rooms', '/?rooms', 'Community rooms by the hour'], ['Diary', '/', 'Bookings'], ['Rooms admin', 'Rooms', 'Members']],
}
