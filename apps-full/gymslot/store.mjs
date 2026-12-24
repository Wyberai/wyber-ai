// Sample activity and screens for the store pictures. Slots are booked for
// tomorrow so the pictures are full whatever time they are taken.
const screens = [['Floor', '/', 'Rack 1'], ['Kit', 'Kit🛠', 'Add a station'], ['Member', '/', 'Rack 1']]
export default {
  async demo(api) {
    const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
    const tokens = []
    for (const name of ['Priya', 'Jon', 'Sami']) tokens.push((await api('/public/join', 'POST', { name })).token)
    const d = await api('/floor')
    for (const [i, station, hour] of [[0, 0, 7], [1, 1, 7], [2, 0, 8], [1, 2, 18]]) await api(`/public/member/${tokens[i]}`, 'POST', { what: 'book', station: d.stations[station].id, hour, date })
    screens[2][1] = `/?m=${tokens[0]}`
  },
  screens,
}
