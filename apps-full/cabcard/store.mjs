// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/shifts', 'POST', { float: 2000 })
    for (const [fare, tip, how] of [[1250, 200, 'cash'], [2340, 300, 'card'], [890, 0, 'cash'], [4100, 500, 'account']]) await api('/fares', 'POST', { fare, tip, how })
    await api('/costs', 'POST', { what: 'Fuel', cents: 3000, cash: false })
    await api('/cashup', 'POST', { counted: 4340, miles: 42 })
    await api('/shifts', 'POST', { float: 2000 })
    for (const [fare, tip, how] of [[1600, 250, 'card'], [720, 100, 'cash']]) await api('/fares', 'POST', { fare, tip, how })
  },
  screens: [['Shift', '/', 'Taken this shift'], ['Days', 'Days📅', '30 days net'], ['Me', 'Me⚙', 'home screen']],
}
