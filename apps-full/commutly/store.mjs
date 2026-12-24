// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/routes_', 'POST', { name: 'To work', by: '09:00', days: [0, 1, 2, 3, 4, 5, 6], guess: 35, ready: 25, buffer: 5, note: 'The 42 from the corner' })
    await api('/routes_', 'POST', { name: 'School run', by: '15:15', days: [1, 2, 3, 4, 5], guess: 20 })
  },
  screens: [['Next', '/', 'To work'], ['Plan', 'Plan🗓', 'Add a journey'], ['Record', 'Record📈', 'Recent']],
}
