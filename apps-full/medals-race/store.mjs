// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    await api('/races', 'POST', { name: 'Harbour 10k', date: day(70), metres: 10000, base: 12000 })
    await api('/runs', 'POST', { metres: 5000, seconds: 1700, date: day(-1) })
    await api('/runs', 'POST', { metres: 3200, seconds: 1150, date: day(-3) })
  },
  screens: [['Race', '/', 'Harbour 10k'], ['Runs', 'Runs👟', 'Log a run'], ['Me', 'Me⚙', 'home screen']],
}
