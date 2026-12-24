// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/rest')
    const at = (n) => new Date(Date.parse(d.today) + n * 864e5).toISOString().slice(0, 10)
    await api('/shifts', 'POST', { date: at(0), kind: 'night', days: 3 })
    await api('/shifts', 'POST', { date: at(3), kind: 'off', days: 2 })
    for (const [n, minutes] of [[-3, 330], [-2, 370], [-1, 300]]) await api('/sleeps', 'POST', { date: at(n), minutes, quality: 2 })
  },
  screens: [['Tonight', '/', 'How did you sleep'], ['Rota', 'Rota🗓', 'Set shifts'], ['Week', 'Week📊', 'Sleep you need']],
}
