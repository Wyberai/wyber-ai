// Sample activity and screens for the store pictures. The fighters are made up.
const screens = [['Card', '/', 'Room link'], ['Add', 'Add➕', 'Add a bout'], ['Room', '/', 'Round']]
export default {
  async demo(api) {
    await api('/bouts', 'POST', { red: 'Okafor', blue: 'Varga', rounds: 8 })
    const d = await api('/card')
    for (const [round, winner, blueDown] of [[1, 'red'], [2, 'blue'], [3, 'red', 1]]) await api(`/bouts/${d.bouts[0].id}/score`, 'POST', { round, winner, blueDown })
    screens[2][1] = `/?room=${d.bouts[0].token}`
  },
  screens,
}
