// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { token } = await api('/public/join', 'POST', { name: 'Marcus Bell', email: 'm1@example.test', area: 'Northfield' })
    const d = await api('/public/me/' + token)
    await api('/public/me/' + token, 'POST', { action: 'ask', run: d.runs.find((r) => r.area === 'Northfield').id, days: [0, 1] })
  },
  screens: [['Join', '/?join', 'Share the drive to work'], ['Lifts', '/', 'Priti Shah'], ['Colleagues', 'Colleagues', 'Marcus Bell']],
}
