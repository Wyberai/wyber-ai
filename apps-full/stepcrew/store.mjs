// Sample activity and screens for the store pictures.
const screens = [['Board', '/', 'Coast to coast'], ['Crew', 'Crew👥', 'Challenge dates'], ['Walker', '/', 'Your week']]
export default {
  async demo(api) {
    for (const [name, team] of [['Ana', 'Accounts'], ['Bram', 'Warehouse'], ['Cara', 'Accounts'], ['Dee', 'Warehouse']]) await api('/walkers', 'POST', { name, team })
    const d = await api('/crew')
    for (const [i, w] of d.walkers.entries()) await api(`/walkers/${w.id}/steps`, 'POST', { steps: 6200 + i * 1900 })
    screens[2][1] = `/?walker=${d.walkers[0].token}`
  },
  screens,
}
