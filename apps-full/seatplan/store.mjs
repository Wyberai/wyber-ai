// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const today = new Date().toLocaleDateString('en-CA')
    await api('/me/team', 'POST', { team: 'Design' })
    await api('/bookings', 'POST', { deskId: 'A2', date: today })
  },
  screens: [['Floor', '/', 'You have desk A2'], ['Usage', 'Usage', 'desks']],
}
