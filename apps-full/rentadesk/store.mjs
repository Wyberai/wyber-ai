// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, plan] of [['Lena Ortiz', 'Studio'], ['Tom Ashby', 'Desk'], ['Priya Nair', 'Flex']]) await api('/members', 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test', plan })
    const d = await api('/space')
    for (const [i, [r, m, start, hours]] of [[0, 0, 9, 3], [1, 1, 11, 2], [2, 2, 14, 1], [0, 2, 14, 2], [1, 0, 15, 3]].entries()) await api('/bookings', 'POST', { room: d.rooms[r].id, member: d.members[m].id, date: d.today, start, hours }).catch(() => i)
  },
  screens: [['Rooms', '/', 'Anvil'], ['Members', 'Members', 'Priya Nair']],
}
