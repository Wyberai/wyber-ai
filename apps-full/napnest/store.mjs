// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/babies', 'POST', { name: 'Noor', born: '2026-06-01' })
    const [b] = (await api('/nest')).babies
    for (const back of [30, 26, 20, 9, 5, 2]) await api(`/babies/${b.id}/past`, 'POST', { asleep: new Date(Date.now() - back * 36e5).toISOString(), awake: new Date(Date.now() - back * 36e5 + 80 * 6e4).toISOString() })
    await api(`/babies/${b.id}/asleep`, 'POST', {})
  },
  screens: [['Now', '/', 'night wake'], ['Week', 'Week📊', 'hours asleep'], ['Family', 'Family🍼', 'Add a baby']],
}
