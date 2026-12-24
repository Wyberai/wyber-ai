// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/tanks/t1/test', 'POST', { readings: { ph: 7.4, chlorine: 2, alkalinity: 100 } })
    await api('/tanks/t2/test', 'POST', { readings: { ph: 8.3, chlorine: 0.4, alkalinity: 90 } })
    await api('/tanks/t3/test', 'POST', { readings: { ph: 7.1, ammonia: 0.1, nitrite: 0.2, temperature: 25 } })
    await api('/tanks/t4/test', 'POST', { readings: { ph: 8.2, ammonia: 0.05, salinity: 37, temperature: 25.5 } })
  },
  screens: [['Water', '/', 'Learner pool'], ['Settings', 'Settings', 'Webhooks']],
}
