// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    const ids = []
    for (const [guest, room, from, to] of [['R. Banerjee', '101', 0, 3], ['The Olsens', '105', 0, 2], ['M. Duarte', '202', 0, 1], ['J. Whitfield', '204', 0, 4], ['K. Abara', '103', 1, 5], ['S. Ivanova', '206', 3, 8]]) ids.push((await api('/stays', 'POST', { guest, room, arrive: day(from), depart: day(to) })).id)
    for (const id of ids.slice(0, 3)) await api(`/stays/${id}/act`, 'POST', { action: 'checkin' })
    await api(`/stays/${ids[2]}/act`, 'POST', { action: 'checkout' })
    await api('/rooms/204/house', 'POST', { to: 'dirty' })
    await api('/rooms/106/fault', 'POST', { fault: 'Shower leaking' })
  },
  screens: [['Room rack', '/', 'R. Banerjee'], ['Bookings', 'Bookings', 'The Olsens'], ['Occupancy', 'Occupancy', 'Tonight']],
}
