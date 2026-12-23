// Sample activity and screens for the store pictures.
const screens = [['Slots', '/', 'Washer 1'], ['Block', 'Block🏢', 'Add machine'], ['Flat', '/', 'slots a week']]
export default {
  async demo(api) {
    for (const name of ['Washer 1', 'Dryer']) await api('/machines', 'POST', { name })
    for (const name of ['2A', '3B']) await api('/flats', 'POST', { name })
    const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA')
    const d = await api('/days/' + tomorrow)
    await api('/slots', 'POST', { flat: d.flats[0].id, machine: d.grid[0].id, date: tomorrow, start: 9 })
    await api('/slots', 'POST', { flat: d.flats[1].id, machine: d.grid[1].id, date: tomorrow, start: 17 })
    screens[2][1] = `/?flat=${d.flats[0].token}`
  },
  screens,
}
