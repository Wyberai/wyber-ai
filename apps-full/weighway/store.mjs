// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (let i = 24; i >= 0; i -= 2) await api('/weighs', 'POST', { kg: 81 - (24 - i) * 0.08 + (i % 4 ? 0.5 : -0.3), date: new Date(Date.now() - i * 86400000).toISOString().slice(0, 10) })
    await api('/goal', 'POST', { kg: 76 })
  },
  screens: [['Today', '/', 'Weigh in'], ['Goal', 'Goal🎯', 'Set a goal'], ['History', 'History📜', 'Download my readings']],
}
